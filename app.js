import { TEMPLATES, ANIMS, drawText, measureText } from './templates.js';
import { TRANSITIONS } from './transitions.js';
import { render, layout, duration, len, boxOf } from './render.js';
import { exportVideo } from './export.js';
import * as db from './store.js';

const $ = id => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d'), tl = $('timeline'), tracks = $('tracks');
const S = { clips: [], overlays: [], texts: [] };
let t = 0, playing = false, sel = null, pps = 60, dirty = true, history = [], last = 0, out = { W: 720, H: 1280 };

const snapshot = () => { history.push({ clips: S.clips.map(o => ({ ...o })), overlays: S.overlays.map(o => ({ ...o })), texts: S.texts.map(o => ({ ...o })) }); if (history.length > 50) history.shift(); };
const total = () => duration(S.clips);
const fmt = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const even = n => Math.round(n / 2) * 2;

// ---------- média ----------
function load(file) {
  const url = URL.createObjectURL(file);
  return new Promise((ok, fail) => {
    const bad = () => fail(new Error(`Soubor „${file.name}“ nejde otevřít.`));
    if (file.type.startsWith('image')) {
      const el = new Image();
      el.onload = () => ok({ type: 'image', file, el, url, w: el.naturalWidth, h: el.naturalHeight, dur: 3600, in: 0, out: 3 });
      el.onerror = bad; el.src = url;
    } else {
      const el = document.createElement('video');
      el.playsInline = true; el.preload = 'auto'; el.src = url;
      el.onloadedmetadata = () => ok({ type: 'video', file, el, url, w: el.videoWidth, h: el.videoHeight, dur: el.duration, in: 0, out: el.duration });
      el.onerror = bad;
      el.onseeked = el.onloadeddata = () => { dirty = true; };
      el.load();
    }
  });
}
// každý klip má vlastní přehrávač, aby šel přechod i mezi dvěma částmi stejného videa
async function clone(item) { const c = await load(item.file); return { ...item, el: c.el, url: c.url, unlocked: false }; }

$('f-main').onchange = async e => {
  const files = [...e.target.files]; e.target.value = '';
  snapshot();
  for (const f of files) {
    try { S.clips.push({ ...(await load(f)), kind: 'clip', trans: 'none', transDur: 0.6, muted: false }); }
    catch (err) { alert(err.message); }
  }
  refresh();
};
$('f-over').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const m = await load(f); snapshot();
    const length = m.type === 'image' ? 3 : m.dur;
    sel = { ...m, kind: 'over', x: 0.5, y: 0.5, scale: 1, rot: 0, start: t, end: t + length, muted: false };
    S.overlays.push(sel); refresh();
  } catch (err) { alert(err.message); }
};

// ---------- náhled ----------
function size() {
  const c = S.clips[0]; if (!c) return;
  const want = +$('res').value;
  const k = want ? want / Math.min(c.w, c.h) : 1;
  out = { W: even(c.w * k), H: even(c.h * k) };
  // náhled max 1280 px kvůli plynulosti, export je v plném rozlišení
  const p = Math.min(1, 1280 / Math.max(out.W, out.H));
  cv.width = even(out.W * p); cv.height = even(out.H * p);
  $('info').textContent = `Export ${out.W}×${out.H}`;
}
function paint(item, _, c, x, y, w, h) {
  if (item.type === 'video' && item.el.readyState < 2) return;
  c.drawImage(item.el, x, y, w, h);
}
function sync() {
  const active = new Map();
  for (const l of layout(S.clips)) if (t >= l.start && t < l.end) active.set(l.c, l.c.in + t - l.start);
  for (const o of S.overlays) if (t >= o.start && t < o.end) active.set(o, o.in + t - o.start);
  for (const item of [...S.clips, ...S.overlays]) {
    if (item.type !== 'video') continue;
    const v = item.el, at = active.get(item);
    v.muted = item.muted;
    if (at === undefined) { if (!v.paused) v.pause(); continue; }
    if (playing) {
      if (Math.abs(v.currentTime - at) > 0.25 && !v.seeking) v.currentTime = at;
      if (v.paused) v.play().catch(() => {});
    } else {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - at) > 0.02 && !v.seeking) v.currentTime = at;
    }
  }
}
function frame(now) {
  if (playing) {
    t += Math.min(0.1, (now - last) / 1000);
    if (t >= total()) { t = total(); toggle(false); }
    tl.scrollLeft = t * pps; dirty = true;
  }
  last = now; sync();
  if (dirty) {
    dirty = false;
    // po skončení posledního záběru ukázat jeho poslední snímek
    const vt = Math.min(t, Math.max(0, total() - 0.001));
    render(ctx, cv.width, cv.height, vt, S, paint);
    if (sel && sel.kind !== 'clip' && !playing && vt >= sel.start && vt < sel.end) {
      const b = boxOf(ctx, sel, cv.width, cv.height), u = cv.width / cv.clientWidth;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(sel.rot);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * u; ctx.setLineDash([6 * u, 4 * u]); ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
      ctx.fillStyle = '#00c2d1'; ctx.beginPath(); ctx.arc(b.w / 2, b.h / 2, 11 * u, 0, 7); ctx.fill(); ctx.restore();
    }
    $('time').textContent = `${fmt(t)} / ${fmt(total())}`;
  }
  requestAnimationFrame(frame);
}
function toggle(on = !playing) {
  if (on && !total()) return;
  if (on && t >= total() - 0.05) t = 0;
  // iPhone povolí zvuk jen po dotyku, proto všechna videa "odemkneme"
  if (on) for (const i of [...S.clips, ...S.overlays]) if (i.type === 'video' && !i.unlocked) { i.unlocked = true; i.el.play().then(() => { if (!playing) i.el.pause(); }).catch(() => {}); }
  playing = on; $('play').textContent = on ? '⏸' : '▶'; dirty = true;
}
$('play').onclick = () => toggle();

// ---------- prsty na videu: posun, zvětšení, otočení ----------
const pts = new Map(); let g = null;
const pos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }; };
function local(o, p) { const b = boxOf(ctx, o, cv.width, cv.height), dx = p.x - b.x, dy = p.y - b.y, c = Math.cos(-o.rot), s = Math.sin(-o.rot); return { x: dx * c - dy * s, y: dx * s + dy * c, b }; }
function hit(p) {
  return [...S.overlays, ...S.texts].reverse().find(o => { if (t < o.start || t >= o.end) return false; const l = local(o, p); return Math.abs(l.x) <= l.b.w / 2 + 15 && Math.abs(l.y) <= l.b.h / 2 + 15; });
}
function begin(resize) {
  const [a, b] = [...pts.values()];
  const c = boxOf(ctx, sel, cv.width, cv.height);
  g = { x: sel.x, y: sel.y, scale: sel.scale, rot: sel.rot, a, resize: resize && !b, two: !!b, cx: c.x, cy: c.y };
  if (b) { g.dist = Math.hypot(b.x - a.x, b.y - a.y); g.ang = Math.atan2(b.y - a.y, b.x - a.x); g.mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
}
cv.onpointerdown = e => {
  cv.setPointerCapture(e.pointerId); toggle(false);
  const p = pos(e); pts.set(e.pointerId, p);
  let resize = false;
  if (pts.size === 1) {
    if (sel && sel.kind !== 'clip' && t >= sel.start && t < sel.end) { const l = local(sel, p), u = cv.width / cv.clientWidth; resize = Math.hypot(l.x - l.b.w / 2, l.y - l.b.h / 2) < 26 * u; }
    if (!resize) sel = hit(p) || null;
    drawTimeline();
  }
  if (sel && sel.kind !== 'clip') begin(resize);
  dirty = true;
};
cv.onpointermove = e => {
  if (!pts.has(e.pointerId)) return;
  pts.set(e.pointerId, pos(e));
  if (!g || !sel) return;
  if (!g.saved) { snapshot(); g.saved = true; }
  const [a, b] = [...pts.values()];
  if (g.two && b) {
    sel.scale = Math.max(0.15, Math.min(12, g.scale * Math.hypot(b.x - a.x, b.y - a.y) / g.dist));
    sel.rot = g.rot + Math.atan2(b.y - a.y, b.x - a.x) - g.ang;
    sel.x = g.x + ((a.x + b.x) / 2 - g.mid.x) / cv.width; sel.y = g.y + ((a.y + b.y) / 2 - g.mid.y) / cv.height;
  } else if (g.resize) {
    sel.scale = Math.max(0.15, Math.min(12, g.scale * Math.hypot(a.x - g.cx, a.y - g.cy) / Math.hypot(g.a.x - g.cx, g.a.y - g.cy)));
  } else {
    sel.x = g.x + (a.x - g.a.x) / cv.width; sel.y = g.y + (a.y - g.a.y) / cv.height;
    if (Math.abs(sel.x - 0.5) < 0.015) sel.x = 0.5;
    if (Math.abs(sel.y - 0.5) < 0.015) sel.y = 0.5;
  }
  dirty = true;
};
cv.onpointerup = cv.onpointercancel = e => { pts.delete(e.pointerId); g = null; if (pts.size && sel && sel.kind !== 'clip') begin(false); };
cv.ondblclick = () => { if (sel?.kind === 'text') textSheet(); };

// ---------- časová osa ----------
tl.onscroll = () => { if (!playing) { t = Math.min(total(), tl.scrollLeft / pps); dirty = true; } };
tl.onpointerdown = () => toggle(false);
function drawTimeline() {
  tracks.textContent = '';
  tracks.style.width = total() * pps + 'px';
  const add = (o, cls, start, length, label, row) => {
    const d = document.createElement('div');
    d.className = `item ${cls}` + (sel === o ? ' sel' : '');
    d.style.left = start * pps + 'px'; d.style.width = Math.max(8, length * pps) + 'px';
    if (row !== undefined) d.style.top = 64 + row * 32 + 'px';
    if (o.type === 'image') d.style.backgroundImage = `url(${o.url})`;
    d.textContent = label;
    d.onclick = () => { sel = o; drawTimeline(); dirty = true; };
    if (sel === o) for (const side of ['l', 'r']) d.append(handle(o, side));
    tracks.append(d);
  };
  layout(S.clips).forEach((l, i) => {
    add(l.c, 'clip', l.start, len(l.c), `${l.c.muted ? '🔇 ' : ''}${len(l.c).toFixed(1)} s`);
    if (i) { const b = document.createElement('button'); b.className = 'tbtn'; b.textContent = l.c.trans === 'none' ? '│' : '⋈'; b.style.left = l.start * pps - 14 + 'px'; b.onclick = () => transSheet(l.c); tracks.append(b); }
  });
  let row = 0;
  for (const o of S.overlays) add(o, 'over', o.start, o.end - o.start, o.file.name, row++);
  for (const o of S.texts) add(o, 'txt', o.start, o.end - o.start, o.text, row++);
  tracks.style.height = 70 + row * 32 + 'px';
}
// bílé úchyty = zkracování a prodlužování
function handle(o, side) {
  const h = document.createElement('div'); h.className = 'handle ' + side; h.textContent = '┃';
  h.onclick = e => e.stopPropagation();
  h.onpointerdown = e => {
    e.stopPropagation(); e.preventDefault(); toggle(false); snapshot();
    h.setPointerCapture(e.pointerId);
    const x0 = e.clientX, v = { in: o.in, out: o.out, start: o.start, end: o.end }, box = h.parentElement, w0 = box.offsetWidth, l0 = box.offsetLeft;
    h.onpointermove = ev => {
      const d = (ev.clientX - x0) / pps;
      const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
      if (o.kind === 'clip') {
        if (side === 'l') o.in = clamp(v.in + d, 0, o.out - 0.2); else o.out = clamp(v.out + d, o.in + 0.2, o.dur);
        box.style.width = len(o) * pps + 'px';
      } else {
        const max = o.type === 'video';
        if (side === 'l') { const s = clamp(v.start + d, max ? Math.max(0, v.start - v.in) : 0, v.end - 0.2); if (max) o.in = v.in + s - v.start; o.start = s; box.style.left = l0 + (s - v.start) * pps + 'px'; box.style.width = w0 - (s - v.start) * pps + 'px'; }
        else { o.end = clamp(v.end + d, o.start + 0.2, max ? o.start + o.dur - o.in : 3600); box.style.width = (o.end - o.start) * pps + 'px'; }
      }
      dirty = true;
    };
    h.onpointerup = h.onpointercancel = () => refresh();
  };
  return h;
}
$('zin').onclick = () => { pps = Math.min(240, pps * 1.5); drawTimeline(); tl.scrollLeft = t * pps; };
$('zout').onclick = () => { pps = Math.max(8, pps / 1.5); drawTimeline(); tl.scrollLeft = t * pps; };

function refresh() {
  if (sel && ![...S.clips, ...S.overlays, ...S.texts].includes(sel)) sel = null;
  t = Math.min(t, total());
  size(); drawTimeline(); tl.scrollLeft = t * pps; dirty = true;
}

// ---------- panely ----------
function closeSheet() { $('sheet').hidden = true; document.body.classList.remove('editing'); dirty = true; }
function sheet(title) { toggle(false); document.body.classList.add('editing'); $('sheet').hidden = false; $('sheet-title').textContent = title; const b = $('sheet-body'); b.textContent = ''; return b; }
$('sheet-close').onclick = () => { closeSheet(); refresh(); };
const el = (tag, props = {}, parent) => { const e = Object.assign(document.createElement(tag), props); parent?.append(e); return e; };
function chips(parent, list, current, pick) {
  const row = el('div', { className: 'chips' }, parent);
  for (const [key, label] of list) el('button', { textContent: label, className: key === current ? 'on' : '', onclick: ev => { [...row.children].forEach(c => c.className = ''); ev.target.className = 'on'; pick(key); dirty = true; } }, row);
}
function textSheet() {
  const o = sel, body = sheet('Text');
  el('input', { type: 'text', value: o.text, maxLength: 120, oninput: e => { o.text = e.target.value || ' '; dirty = true; drawTimeline(); } }, body);
  el('p', { textContent: 'Animace' }, body);
  chips(body, ANIMS.map(a => [a, a]), o.anim, a => { o.anim = a; });
  const grid = el('div', { className: 'grid' }, body);
  TEMPLATES.forEach((tpl, i) => {
    const b = el('button', { className: tpl === o.tpl ? 'on' : '', ariaLabel: `Šablona ${i + 1}` }, grid);
    const c = el('canvas', { width: 180, height: 80 }, b), x = c.getContext('2d');
    const draw = () => { x.clearRect(0, 0, 180, 80); x.save(); x.translate(90, 40); const m = measureText(x, 'Text', tpl, 36); const k = Math.min(1, 160 / m.w); x.scale(k, k); drawText(x, 'Text', tpl, 36); x.restore(); };
    draw(); document.fonts.load(`40px "${tpl.font}"`, 'Text ěščř').then(() => { draw(); dirty = true; });
    b.onclick = () => { o.tpl = tpl; [...grid.children].forEach(n => n.className = ''); b.className = 'on'; dirty = true; };
  });
}
function transSheet(clip) {
  const body = sheet('Přechod');
  const set = fn => { fn(clip); drawTimeline(); t = Math.max(0, layout(S.clips).find(l => l.c === clip).start + 0.3); tl.scrollLeft = t * pps; };
  chips(body, Object.entries(TRANSITIONS), clip.trans, k => { snapshot(); set(c => c.trans = k); toggle(true); });
  const lab = el('label', { textContent: 'Délka' }, body);
  el('input', { type: 'range', min: 0.2, max: 2, step: 0.1, value: clip.transDur, oninput: e => set(c => c.transDur = +e.target.value) }, lab);
  el('button', { textContent: 'Použít na všechny střihy', onclick: () => { snapshot(); S.clips.forEach((c, i) => { if (i) { c.trans = clip.trans; c.transDur = clip.transDur; } }); refresh(); } }, body);
}

// ---------- nástroje ----------
const actions = {
  add: () => $('f-main').click(),
  overlay: () => S.clips.length ? $('f-over').click() : alert('Nejdřív přidej hlavní video.'),
  text: () => {
    if (!S.clips.length) return alert('Nejdřív přidej video nebo fotku.');
    if (sel?.kind !== 'text') {
      snapshot(); const start = Math.min(t, total() - 0.1);
      sel = { kind: 'text', text: 'Tvůj text', tpl: TEMPLATES[0], anim: 'žádná', x: 0.5, y: 0.75, scale: 1, rot: 0, start, end: Math.min(start + 3, total()) };
      S.texts.push(sel); refresh();
    }
    textSheet();
  },
  split: async () => {
    if (sel && sel.kind !== 'clip') {
      if (t <= sel.start + 0.1 || t >= sel.end - 0.1) return;
      snapshot(); const list = sel.kind === 'text' ? S.texts : S.overlays;
      const b = sel.type ? await clone(sel) : { ...sel };
      b.start = t; if (sel.type) b.in = sel.in + t - sel.start;
      sel.end = t; list.push(b); return refresh();
    }
    const l = layout(S.clips).findLast(l => t > l.start + 0.1 && t < l.end - 0.1);
    if (!l) return alert('Posuň bílou čáru doprostřed záběru, který chceš rozstřihnout.');
    snapshot();
    const b = await clone(l.c), at = l.c.in + t - l.start;
    b.in = at; b.trans = 'none'; l.c.out = at;
    S.clips.splice(S.clips.indexOf(l.c) + 1, 0, b); sel = b; refresh();
  },
  trans: () => {
    const l = layout(S.clips);
    if (l.length < 2) return alert('Přechod potřebuje aspoň dva záběry. Přidej další nebo záběr rozstřihni.');
    const i = sel?.kind === 'clip' && S.clips.indexOf(sel) > 0 ? S.clips.indexOf(sel) : l.slice(1).reduce((best, x, j) => Math.abs(x.start - t) < Math.abs(l[best].start - t) ? j + 1 : best, 1);
    transSheet(S.clips[i]);
  },
  mute: () => { if (!sel?.type) return alert('Klepni na video na časové ose.'); snapshot(); sel.muted = !sel.muted; refresh(); },
  del: () => {
    if (!sel) return alert('Nejdřív klepni na to, co chceš smazat.');
    snapshot();
    for (const k of ['clips', 'overlays', 'texts']) S[k] = S[k].filter(o => o !== sel);
    sel = null; refresh();
  },
};
$('tools').onclick = e => { const b = e.target.closest('button'); if (b) { toggle(false); closeSheet(); actions[b.dataset.a](); } };
$('undo').onclick = () => { const h = history.pop(); if (h) { Object.assign(S, h); sel = null; closeSheet(); refresh(); } };
$('res').onchange = () => { size(); dirty = true; };

// ---------- export ----------
$('export').onclick = async () => {
  if (!S.clips.length) return alert('Nejdřív přidej video.');
  toggle(false); closeSheet(); size();
  const abort = new AbortController(), btns = $('modal-btns'), bar = $('bar'), msg = $('msg');
  const button = (label, fn, cls = '') => el('button', { textContent: label, onclick: fn, className: cls }, btns);
  $('modal').hidden = false; bar.hidden = false; bar.value = 0; btns.textContent = '';
  msg.textContent = `Exportuju ${out.W}×${out.H}… Nech aplikaci otevřenou a displej zapnutý.`;
  button('Zrušit', () => abort.abort());
  let lock; try { lock = await navigator.wakeLock?.request('screen'); } catch {}
  try {
    const blob = await exportVideo(S, out.W, out.H, p => bar.value = p, abort.signal);
    const file = new File([blob], `strih-${Date.now()}.mp4`, { type: 'video/mp4' });
    const url = URL.createObjectURL(blob);
    msg.textContent = `Hotovo! ${out.W}×${out.H}, ${(blob.size / 1e6).toFixed(1)} MB`;
    btns.textContent = ''; bar.hidden = true;
    el('button', { textContent: 'Stáhnout', className: 'primary', onclick: () => el('a', { href: url, download: file.name }).click() }, btns);
    if (navigator.canShare?.({ files: [file] })) button('Sdílet / uložit', () => navigator.share({ files: [file] }).catch(() => {}));
    button('Zavřít', () => { $('modal').hidden = true; URL.revokeObjectURL(url); });
  } catch (e) {
    console.error(e);
    msg.textContent = abort.signal.aborted ? 'Export zrušen.' : `Export se nepovedl: ${e.message}`;
    btns.textContent = ''; bar.hidden = true; button('Zavřít', () => $('modal').hidden = true);
  } finally { lock?.release(); }
};
// ---------- ukládání ----------
let user = null, savedSig = '', saving = null, saveState = '';
const stored = new Set();
const KINDS = ['clips', 'overlays', 'texts'];
function serialize() {
  const data = { res: $('res').value };
  for (const k of KINDS) data[k] = S[k].map(({ el, url, file, tpl, unlocked, ...o }) => {
    if (file) { file.uid ??= crypto.randomUUID(); o.fileId = file.uid; }
    if (tpl) o.tpl = TEMPLATES.indexOf(tpl);
    return o;
  });
  return data;
}
async function save() {
  if (!user) return;
  if (saving) return saving;
  const data = serialize(), sig = JSON.stringify(data);
  if (sig === savedSig) return;
  saving = (async () => {
    try {
      const used = new Set();
      for (const o of [...S.clips, ...S.overlays]) {
        const id = o.file.uid; used.add(id);
        // velké soubory se zapisují jen jednou
        if (!stored.has(id)) { await db.put('files', `${user}/${id}`, o.file); stored.add(id); }
      }
      await db.put('projects', user, data);
      for (const id of stored) if (!used.has(id)) { await db.del('files', `${user}/${id}`); stored.delete(id); }
      savedSig = sig; saveState = 'Uloženo';
    } catch (e) {
      console.error(e); saveState = 'NEULOŽENO – málo místa v telefonu';
      $('info').textContent = saveState;
    } finally { saving = null; }
  })();
  return saving;
}
async function restore() {
  const data = await db.get('projects', user);
  for (const key of await db.keys('files')) if (key.startsWith(user + '/')) stored.add(key.slice(user.length + 1));
  if (!data) return;
  const files = new Map();
  for (const k of KINDS) for (const o of data[k]) {
    if (k === 'texts') { S.texts.push({ ...o, tpl: TEMPLATES[o.tpl] }); continue; }
    const { fileId, ...rest } = o;
    if (!files.has(fileId)) { const f = await db.get('files', `${user}/${fileId}`); if (f) f.uid = fileId; files.set(fileId, f); }
    const file = files.get(fileId); if (!file) continue;
    const m = await load(file);
    S[k].push({ ...rest, file, el: m.el, url: m.url });
  }
  $('res').value = data.res;
  refresh();
  savedSig = JSON.stringify(serialize()); saveState = 'Uloženo';
}
setInterval(() => { if (!g) save(); }, 1500);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
window.onbeforeunload = e => { if (user && S.clips.length && JSON.stringify(serialize()) !== savedSig) { save(); e.preventDefault(); } };

// ---------- přihlášení ----------
$('login').onsubmit = async e => {
  e.preventDefault();
  const msg = $('login-msg'), buttons = [...$('login').querySelectorAll('button')];
  buttons.forEach(b => b.disabled = true); msg.textContent = '';
  try {
    const id = await (e.submitter?.value === 'register' ? db.register : db.login)($('name').value, $('pass').value);
    user = id; $('pass').value = '';
    navigator.storage?.persist?.();
    try { await restore(); } catch (err) { console.error(err); user = null; throw new Error('Uložený projekt se nepodařilo načíst.'); }
    $('login').hidden = true;
  } catch (err) { msg.textContent = err.message; }
  buttons.forEach(b => b.disabled = false);
};
$('account').onclick = () => {
  const body = sheet('Účet: ' + user);
  el('p', { textContent: saveState || 'Zatím není co ukládat.' }, body);
  const row = el('div', { className: 'chips' }, body);
  el('button', { textContent: 'Nový projekt', onclick: () => {
    if (!confirm('Smazat rozdělané video a začít znovu?')) return;
    for (const k of KINDS) S[k] = [];
    history = []; sel = null; closeSheet(); refresh(); $('info').textContent = 'Přidej video nebo fotku'; save();
  } }, row);
  el('button', { textContent: 'Odhlásit', onclick: async () => { await saving; await save(); location.reload(); } }, row);
};
requestAnimationFrame(frame);
