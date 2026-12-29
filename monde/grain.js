/*
 * grain — les bosses à facettes du sol de WorldPaint, calculées côté CPU.
 *
 * Même bruit que `moteur/terrain/lowPolyGrain.js` (GLSL) : un réseau triangulaire,
 * qui ne laisse pas voir la grille d'un bruit carré. Le moteur bosselle au
 * shader ; ici tout ce qui est posé lit la hauteur du sol, la bosse doit donc
 * exister dans les cotes.
 */
const K1 = 0.366025404, K2 = 0.211324865;

const fract = (v) => v - Math.floor(v);
function hachage(x, y) {
  let a = fract((x & 255) * 123.34), b = fract((y & 255) * 456.21);
  const d = a * (a + 45.32) + b * (b + 45.32);
  a += d; b += d;
  return fract(a * b);
}
function apport(dx, dy, ix, iy) {
  const h = 0.5 - dx * dx - dy * dy;
  if (h <= 0) return 0;
  const a = hachage(ix, iy) * 2 * Math.PI;
  return h * h * h * h * (dx * Math.cos(a) + dy * Math.sin(a));
}

/** Bruit sur réseau triangulaire, dans [-1, 1]. */
export function grain(x, y) {
  const ix = Math.floor(x + (x + y) * K1), iy = Math.floor(y + (x + y) * K1);
  const ax = x - ix + (ix + iy) * K2, ay = y - iy + (ix + iy) * K2;
  const ox = ax > ay ? 1 : 0, oy = 1 - ox;
  const n = apport(ax, ay, ix, iy) + apport(ax - ox + K2, ay - oy + K2, ix + ox, iy + oy) + apport(ax - 1 + 2 * K2, ay - 1 + 2 * K2, ix + 1, iy + 1);
  return Math.max(-1, Math.min(1, n * 70));
}
