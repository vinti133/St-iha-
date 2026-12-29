// A = odcházející záběr, B = přicházející, p = 0..1
export const TRANSITIONS = {
  none: 'Ostrý střih', fade: 'Prolnutí', black: 'Přes černou', white: 'Bílý záblesk',
  slideL: 'Posun ←', slideR: 'Posun →', slideU: 'Posun ↑', slideD: 'Posun ↓',
  wipeL: 'Setření ←', wipeR: 'Setření →', coverU: 'Překrytí ↑', zoomIn: 'Přiblížení', zoomOut: 'Oddálení',
  circle: 'Kruh', diamond: 'Kosočtverec', spin: 'Otočení', blinds: 'Žaluzie', split: 'Rozevření', flip: 'Překlopení', glitch: 'Glitch',
};
export function transition(ctx, type, p, W, H, A, B) {
  const e = p * p * (3 - 2 * p);
  const at = (fn, { x = 0, y = 0, s = 1, sx = 1, r = 0, alpha = 1 } = {}) => {
    ctx.save(); ctx.globalAlpha *= alpha;
    ctx.translate(W / 2 + x, H / 2 + y); ctx.rotate(r); ctx.scale(s * sx, s); ctx.translate(-W / 2, -H / 2);
    fn(); ctx.restore();
  };
  const clip = path => { ctx.save(); ctx.beginPath(); path(); ctx.clip(); B(); ctx.restore(); };
  const flat = (c, alpha) => { ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = c; ctx.fillRect(0, 0, W, H); ctx.restore(); };
  switch (type) {
    case 'fade': A(); at(B, { alpha: e }); break;
    case 'black': case 'white': (p < 0.5 ? A : B)(); flat(type === 'black' ? '#000' : '#fff', 1 - Math.abs(2 * p - 1)); break;
    case 'slideL': at(A, { x: -W * e }); at(B, { x: W * (1 - e) }); break;
    case 'slideR': at(A, { x: W * e }); at(B, { x: -W * (1 - e) }); break;
    case 'slideU': at(A, { y: -H * e }); at(B, { y: H * (1 - e) }); break;
    case 'slideD': at(A, { y: H * e }); at(B, { y: -H * (1 - e) }); break;
    case 'wipeL': A(); clip(() => ctx.rect(W * (1 - e), 0, W * e, H)); break;
    case 'wipeR': A(); clip(() => ctx.rect(0, 0, W * e, H)); break;
    case 'coverU': A(); at(B, { y: H * (1 - e) }); break;
    case 'zoomIn': A(); at(B, { s: 0.2 + 0.8 * e, alpha: e }); break;
    case 'zoomOut': B(); at(A, { s: 1 + e, alpha: 1 - e }); break;
    case 'circle': A(); clip(() => ctx.arc(W / 2, H / 2, Math.hypot(W, H) / 2 * e, 0, 7)); break;
    case 'diamond': A(); clip(() => { const r = (W + H) / 2 * e; ctx.moveTo(W / 2, H / 2 - r); ctx.lineTo(W / 2 + r, H / 2); ctx.lineTo(W / 2, H / 2 + r); ctx.lineTo(W / 2 - r, H / 2); }); break;
    case 'spin': if (p < 0.5) at(A, { r: e * Math.PI, s: 1 - e * 1.8 }); else at(B, { r: (e - 1) * Math.PI, s: e * 1.8 - 0.8 }); break;
    case 'blinds': A(); clip(() => { for (let i = 0; i < 8; i++) ctx.rect(0, i * H / 8, W, H / 8 * e); }); break;
    case 'split': A(); clip(() => ctx.rect(W / 2 * (1 - e), 0, W * e, H)); break;
    case 'flip': if (p < 0.5) at(A, { sx: 1 - 2 * p }); else at(B, { sx: 2 * p - 1 }); break;
    case 'glitch': { (p < 0.5 ? A : B)(); const k = 1 - Math.abs(2 * p - 1);
      for (let i = 0; i < 6; i++) { const y = ((i * 0.37 + p * 3) % 1) * H; ctx.save(); ctx.beginPath(); ctx.rect(0, y, W, H * 0.07); ctx.clip(); at(p < 0.5 ? B : A, { x: Math.sin(i * 9 + p * 40) * W * 0.15 * k }); ctx.restore(); } break; }
    default: B();
  }
}
