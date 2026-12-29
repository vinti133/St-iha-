import { drawText, measureText } from './templates.js';
import { transition } from './transitions.js';

export const len = c => c.out - c.in;
export function layout(clips) {
  let t = 0;
  return clips.map((c, i) => {
    const prev = clips[i - 1];
    const d = prev && c.trans !== 'none' ? Math.min(c.transDur, len(prev) / 2, len(c) / 2) : 0;
    const start = t - d; t = start + len(c);
    return { c, start, end: t, d };
  });
}
export const duration = clips => layout(clips).at(-1)?.end ?? 0;

export function boxOf(ctx, o, W, H) {
  const base = Math.min(W, H);
  if (o.kind === 'text') { const size = base * 0.09 * o.scale; const m = measureText(ctx, o.text, o.tpl, size); return { x: o.x * W, y: o.y * H, w: m.w, h: m.h, size }; }
  const w = base * 0.5 * o.scale;
  return { x: o.x * W, y: o.y * H, w, h: w * o.h / o.w };
}

// paint(item, čas_ve_zdroji, ctx, x, y, w, h) nakreslí snímek videa/fotky
export function render(ctx, W, H, t, S, paint) {
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const main = ({ c, start }) => () => {
    const s = Math.min(W / c.w, H / c.h), w = c.w * s, h = c.h * s;
    paint(c, c.in + Math.max(0, t - start), ctx, (W - w) / 2, (H - h) / 2, w, h);
  };
  const L = layout(S.clips);
  let i = L.findLastIndex(l => t >= l.start);
  if (i >= 0 && t <= L[i].end) {
    const cur = L[i];
    if (cur.d && t < cur.start + cur.d) transition(ctx, cur.c.trans, (t - cur.start) / cur.d, W, H, main(L[i - 1]), main(cur));
    else main(cur)();
  }
  for (const o of [...S.overlays, ...S.texts]) {
    if (t < o.start || t >= o.end) continue;
    const b = boxOf(ctx, o, W, H);
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(o.rot);
    if (o.kind === 'text') {
      const a = Math.min(1, (t - o.start) / 0.4);
      let text = o.text;
      if (o.anim === 'objevení') ctx.globalAlpha = a;
      if (o.anim === 'vyskočení') { const s = 1 + 2.7 * (a - 1) ** 3 + 1.7 * (a - 1) ** 2; ctx.scale(s, s); }
      if (o.anim === 'zespodu') { ctx.translate(0, (1 - a) ** 2 * H * 0.2); ctx.globalAlpha = a; }
      if (o.anim === 'psací stroj') text = text.slice(0, Math.ceil((t - o.start) * 14));
      if (o.anim === 'pulzování') { const s = 1 + Math.sin((t - o.start) * 6) * 0.06; ctx.scale(s, s); }
      drawText(ctx, text, o.tpl, b.size);
    } else paint(o, o.in + t - o.start, ctx, -b.w / 2, -b.h / 2, b.w, b.h);
    ctx.restore();
  }
}
