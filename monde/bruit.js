/*
 * bruit — le bruit lissé qui fait le relief : la même graine rend le même
 * terrain. WorldPaint n'en a pas l'équivalent, son relief vient de tuiles ; les
 * tirages, eux, sont ceux de `moteur/core/groundSeed.js`.
 */

function hachage(ix, iz, graine) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(graine, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Bruit de valeur lissé, dans [0, 1]. */
export function bruit(x, z, graine = 1) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hachage(ix, iz, graine), b = hachage(ix + 1, iz, graine);
  const c = hachage(ix, iz + 1, graine), d = hachage(ix + 1, iz + 1, graine);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Marche douce de 0 à 1 entre `a` et `b`. */
export function marche(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
