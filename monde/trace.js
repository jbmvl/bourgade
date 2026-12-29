/*
 * trace — du geste au tracé : ce que devient une ligne dessinée au doigt avant
 * d'entrer dans le réseau. Module pur, en mètres, points `[x, z]`.
 *
 * Le doigt tremble, dépasse et n'arrive jamais exactement sur la rue visée.
 * On simplifie, on arrondit, on accroche les bouts aux rues voisines ; les
 * carrefours eux-mêmes sont l'affaire du graphe de WorldPaint.
 */

/** Portée d'accrochage d'un bout de tracé à une rue, au-delà de sa rive. */
export const ACCROCHE_M = 6;

export const longueur = (pts) => {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return l;
};

/** Projeté d'un point sur une polyligne : `{x, z, d, i, t}`. */
export function projeter(pts, x, z) {
  let mieux = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], dx = pts[i + 1][0] - ax, dz = pts[i + 1][1] - az;
    const l2 = dx * dx + dz * dz;
    const t = l2 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (!mieux || d < mieux.d) mieux = { x: px, z: pz, d, i, t };
  }
  return mieux;
}

/** Ramer–Douglas–Peucker. */
export function simplifier(pts, ecart) {
  if (pts.length < 3) return pts.slice();
  const garder = new Uint8Array(pts.length);
  garder[0] = garder[pts.length - 1] = 1;
  const pile = [[0, pts.length - 1]];
  while (pile.length) {
    const [a, b] = pile.pop();
    let pire = ecart, k = -1;
    for (let i = a + 1; i < b; i++) {
      const d = projeter([pts[a], pts[b]], pts[i][0], pts[i][1]).d;
      if (d > pire) { pire = d; k = i; }
    }
    if (k > 0) { garder[k] = 1; pile.push([a, k], [k, b]); }
  }
  return pts.filter((_, i) => garder[i]);
}

/** Courbe de Catmull-Rom centripète passant par les points, au pas donné. */
export function courber(pts, pas = 4) {
  if (pts.length < 3) return pts.slice();
  const out = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const p1 = pts[i], p2 = pts[i + 1];
    const p0 = pts[i - 1] ?? [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]];
    const p3 = pts[i + 2] ?? [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]];
    const n = Math.max(1, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / pas));
    const k = (a, b) => Math.max(1e-3, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
    const t0 = 0, t1 = k(p0, p1), t2 = t1 + k(p1, p2), t3 = t2 + k(p2, p3);
    for (let s = 1; s <= n; s++) {
      if (s === n) { out.push(p2); break; }
      const t = t1 + ((t2 - t1) * s) / n;
      const m = (a, b, ta, tb) => [0, 1].map((c) => a[c] * ((tb - t) / (tb - ta)) + b[c] * ((t - ta) / (tb - ta)));
      const a1 = m(p0, p1, t0, t1), a2 = m(p1, p2, t1, t2), a3 = m(p2, p3, t2, t3);
      out.push(m(m(a1, a2, t0, t2), m(a2, a3, t1, t3), t1, t2));
    }
  }
  return out;
}

/** Rue la plus proche d'un point parmi `routes`, à portée d'accrochage. */
function rueProche(routes, x, z, demiLargeur) {
  let mieux = null;
  for (const r of routes) {
    const p = projeter(r.pts, x, z);
    if (!p || p.d > ACCROCHE_M + demiLargeur(r.type)) continue;
    // Un bout de rue s'attrape avant son milieu : on prolonge plus qu'on ne greffe.
    for (const b of r.ferme ? [] : [r.pts[0], r.pts[r.pts.length - 1]]) {
      const d = Math.hypot(b[0] - x, b[1] - z);
      if (d < ACCROCHE_M + 2 && (!mieux || d - 4 < mieux.d)) mieux = { x: b[0], z: b[1], d: d - 4, route: r };
    }
    if (!mieux || p.d < mieux.d) mieux = { ...p, route: r };
  }
  return mieux;
}

/**
 * Met au propre un tracé au doigt. Rend `null` si le geste est trop court pour
 * faire une rue.
 *
 * @param {Array<[number, number]>} brut
 * @param {Array<{type:string, pts:Array}>} routes Rues déjà là.
 * @param {(type:string) => number} demiLargeur
 */
export function mettreAuPropre(brut, routes = [], demiLargeur = () => 2.5) {
  let pts = brut.slice();
  // Repasser sur une rue existante ne la double pas : le tracé commence où il la quitte.
  const rogner = () => {
    const depart = rueProche(routes, ...pts[0], demiLargeur);
    if (!depart) return null;
    const marge = demiLargeur(depart.route.type) + 2.5;
    let dernier = depart;
    while (pts.length > 1) {
      const p = projeter(depart.route.pts, ...pts[1]);
      if (p.d > marge) break;
      dernier = p;
      pts.shift();
    }
    pts[0] = [dernier.x, dernier.z];
    return depart.route;
  };
  rogner();
  if (pts.length < 2) return null;
  pts.reverse();
  rogner();
  pts.reverse();
  if (pts.length < 2 || longueur(pts) < 9) return null;

  const [a, b] = [pts[0], pts[pts.length - 1]];
  const corde = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const total = longueur(pts);
  if (corde < 10 && total > 45) pts[pts.length - 1] = [a[0], a[1]];
  else if (corde / total > 0.985) return [a, b].map((p) => p.slice());

  // Lissage du tremblement, bouts fixes, avant de choisir les points qui portent la courbe.
  let lisse = pts;
  for (let passe = 0; passe < 2; passe++) {
    lisse = lisse.map((p, i) => (i && i < lisse.length - 1
      ? [(lisse[i - 1][0] + 2 * p[0] + lisse[i + 1][0]) / 4, (lisse[i - 1][1] + 2 * p[1] + lisse[i + 1][1]) / 4] : p));
  }
  let noeuds = simplifier(lisse, 1.3);
  noeuds = noeuds.filter((p, i) => !i || i === noeuds.length - 1 || Math.hypot(p[0] - noeuds[i - 1][0], p[1] - noeuds[i - 1][1]) > 5);
  return courber(noeuds).map(([x, z]) => [Math.round(x * 100) / 100, Math.round(z * 100) / 100]);
}

/** Point de la polyligne où le cercle est franchi entre `p` et `q`. */
function franchir(p, q, cx, cz, r) {
  const dx = q[0] - p[0], dz = q[1] - p[1], fx = p[0] - cx, fz = p[1] - cz;
  const a = dx * dx + dz * dz, b = 2 * (fx * dx + fz * dz), c = fx * fx + fz * fz - r * r;
  const racine = Math.sqrt(Math.max(0, b * b - 4 * a * c));
  const ts = [(-b - racine) / (2 * a), (-b + racine) / (2 * a)].filter((t) => t >= -1e-6 && t <= 1 + 1e-6);
  const t = ts[0] ?? 0;
  return [p[0] + dx * t, p[1] + dz * t];
}

/**
 * Retire d'une polyligne ce qui tombe dans un disque : la gomme, et les rues
 * qu'un rond-point interrompt. Les morceaux finissent exactement sur le cercle.
 */
export function evider(pts, cx, cz, r, minimum = 6) {
  // Un segment plus long que le disque peut le traverser sans y avoir de sommet.
  const fins = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (r / 2)));
    for (let s = 1; s < n; s++) fins.push([a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n, true]);
    fins.push(b);
  }
  const dedans = fins.map((p) => Math.hypot(p[0] - cx, p[1] - cz) < r);
  if (!dedans.some(Boolean)) return [pts];
  const morceaux = [];
  let courant = [];
  fins.forEach((p, i) => {
    if (i && dedans[i] !== dedans[i - 1]) {
      courant.push(franchir(fins[i - 1], p, cx, cz, r));
      if (dedans[i]) { morceaux.push(courant); courant = []; }
    }
    if (!dedans[i] && !p[2]) courant.push([p[0], p[1]]);
  });
  if (courant.length) morceaux.push(courant);
  return morceaux.filter((m) => m.length > 1 && longueur(m) >= minimum);
}

/** Anneau d'un rond-point, dans le sens de circulation à droite. */
export function anneau(cx, cz, r, n = 28) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = -((i % n) / n) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
  }
  return pts;
}

/**
 * Coupe un tracé aux berges : chaque traversée d'eau devient un pont, bouts
 * reculés de `recul` sur la terre ferme.
 * @returns {Array<{pts:Array, pont:boolean}>}
 */
export function couperPonts(pts, eauEn, recul = 5) {
  const fins = [];
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / 1.5));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) {
      const p = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      fins.push({ p, s: s + (l * k) / n, sommet: k === 0 || k === n });
    }
    s += l;
  }
  const spans = [];
  for (const f of fins) {
    if (!eauEn(...f.p)) continue;
    const d = spans[spans.length - 1];
    if (d && f.s - recul <= d[1]) d[1] = f.s + recul;
    else spans.push([f.s - recul, f.s + recul]);
  }
  if (!spans.length) return [{ pts, pont: false }];
  const estPont = (v) => spans.some(([a, b]) => v >= a && v <= b);
  const out = [];
  let courant = null;
  fins.forEach((f, i) => {
    const pont = estPont(f.s);
    if (!courant || courant.pont !== pont) {
      if (courant && (courant.pts[courant.pts.length - 1] !== f.p)) courant.pts.push(f.p);
      courant = { pts: [f.p], pont };
      out.push(courant);
    } else if (f.sommet || i === fins.length - 1) courant.pts.push(f.p);
  });
  return out.filter((m) => m.pts.length > 1);
}

/** Vrai si le point est dans une forme peinte : surface pleine, ou bande de demi-largeur `r`. */
export function dansForme(s, x, z) {
  if (!s.plein) return projeter(s.pts, x, z)?.d < s.r;
  let dedans = false;
  for (let i = 0, j = s.pts.length - 1; i < s.pts.length; j = i++) {
    const [ax, az] = s.pts[i], [bx, bz] = s.pts[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) dedans = !dedans;
  }
  return dedans;
}

/** Contour `{x, z}` d'une forme peinte ; une bande est rendue par ses deux rives. */
export function contourDe(s) {
  if (s.plein) return s.pts.map(([x, z]) => ({ x, z }));
  const rive = (cote) => s.pts.map(([x, z], i) => {
    const a = s.pts[Math.max(0, i - 1)], b = s.pts[Math.min(s.pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { x: x - ((b[1] - a[1]) / l) * s.r * cote, z: z + ((b[0] - a[0]) / l) * s.r * cote };
  });
  return [...rive(1), ...rive(-1).reverse()];
}
