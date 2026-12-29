// 100 textových šablon = 10 stylů × 10 barevných kombinací
const PALETTES = [
  ['#ffffff', '#000000'], ['#ffe600', '#111111'], ['#ff3b6b', '#ffffff'], ['#00e5ff', '#06283d'], ['#7cff4f', '#0b2a00'],
  ['#ff8a00', '#2b1200'], ['#c77dff', '#1b0033'], ['#111111', '#ffffff'], ['#ff2d2d', '#ffe600'], ['#ffd6e8', '#7a1f4d'],
];
const STYLES = [
  ['obrys', 'Montserrat'], ['stín', 'Anton'], ['neon', 'Pacifico'], ['rámeček', 'Oswald'], ['bublina', 'Rubik'],
  ['přechod', 'Bebas Neue'], ['3D', 'Lobster'], ['dvojitý', 'Playfair Display'], ['fix', 'Caveat'], ['retro', 'Press Start 2P'],
];
export const TEMPLATES = [];
for (const [style, font] of STYLES) for (const [a, b] of PALETTES) TEMPLATES.push({ style, font, a, b });
export const ANIMS = ['žádná', 'objevení', 'vyskočení', 'zespodu', 'psací stroj', 'pulzování'];

export const fontOf = (t, size) => `${['Anton', 'Bebas Neue', 'Lobster', 'Pacifico'].includes(t.font) ? 400 : t.font === 'Press Start 2P' ? 400 : t.font === 'Caveat' || t.font === 'Oswald' ? 700 : 800} ${size}px "${t.font}", sans-serif`;

export function measureText(ctx, text, tpl, size) {
  ctx.font = fontOf(tpl, size);
  const lines = text.split('\n');
  return { w: Math.max(...lines.map(l => ctx.measureText(l).width)) + size * 0.6, h: lines.length * size * 1.3 + size * 0.2, lines };
}

// Kreslí text se středem v bodě 0,0
export function drawText(ctx, text, tpl, size) {
  const { w, h, lines } = measureText(ctx, text, tpl, size);
  const { a, b, style } = tpl;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const each = fn => lines.forEach((l, i) => fn(l, (i - (lines.length - 1) / 2) * size * 1.3));
  const fill = c => { ctx.fillStyle = c; each((l, y) => ctx.fillText(l, 0, y)); };
  const stroke = (c, lw) => { ctx.strokeStyle = c; ctx.lineWidth = lw; each((l, y) => ctx.strokeText(l, 0, y)); };
  const box = (c, r) => { ctx.fillStyle = c; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, r); ctx.fill(); };
  // stíny se neškálují transformací, proto přepočet na pixely plátna
  const m = ctx.getTransform(), k = Math.hypot(m.a, m.b);
  ctx.save();
  switch (style) {
    case 'obrys': stroke(b, size * 0.18); fill(a); break;
    case 'stín': ctx.shadowColor = b; ctx.shadowOffsetX = ctx.shadowOffsetY = size * 0.08 * k; fill(a); break;
    case 'neon': ctx.shadowColor = a; ctx.shadowBlur = size * 0.5 * k; stroke(a, size * 0.08); fill('#fff'); break;
    case 'rámeček': box(b, 0); fill(a); break;
    case 'bublina': box(a, h / 2); fill(b); break;
    case 'přechod': { const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2); g.addColorStop(0.25, a); g.addColorStop(0.8, b); stroke('#fff', size * 0.12); fill(g); break; }
    case '3D': for (let i = Math.round(size * 0.12); i > 0; i -= Math.max(1, size / 100)) { ctx.save(); ctx.translate(i, i); fill(b); ctx.restore(); } fill(a); break;
    case 'dvojitý': stroke(a, size * 0.26); stroke(b, size * 0.14); fill(a); break;
    case 'fix': ctx.fillStyle = b; lines.forEach((l, i) => { const lw = ctx.measureText(l).width + size * 0.3, y = (i - (lines.length - 1) / 2) * size * 1.3; ctx.fillRect(-lw / 2, y - size * 0.1, lw, size * 0.6); }); ctx.shadowColor = '#0008'; ctx.shadowBlur = size * 0.1 * k; fill(a); break;
    case 'retro': ctx.translate(size * 0.1, size * 0.1); fill(b); ctx.translate(-size * 0.1, -size * 0.1); stroke('#000', size * 0.08); fill(a); break;
  }
  ctx.restore();
}
