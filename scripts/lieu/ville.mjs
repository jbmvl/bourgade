/*
 * ville — d'un relevé OpenStreetMap à une ville jouable : rues, bâtiments, sols
 * et arbres d'un lieu réel, ramenés au vocabulaire du jeu.
 *
 * Le résultat est une ville ordinaire, que le joueur peut modifier et gommer.
 * Une emprise relevée devient un ou plusieurs rectangles tournés vers la rue la
 * plus proche ; ce qui mord sur une chaussée, l'eau ou un voisin est rogné.
 *
 *     node scripts/lieu/ville.mjs <releve.json> > lieux/montreuil-bellay.ville.js
 *
 * Relevé : réponse Overpass (`out geom`) couvrant le plateau.
 */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

const pinceau = () => new Proxy({}, {
  get: (o, k) => (k in o ? o[k] : (...a) => (k === 'createImageData' || k === 'getImageData' ? { data: new Uint8ClampedArray((a.at(-2) || 1) * (a.at(-1) || 1) * 4) } : { addColorStop() {} })),
  set: (o, k, v) => { o[k] = v; return true; },
});
globalThis.document ??= { createElement: () => { const g = pinceau(); return { width: 1, height: 1, style: {}, getContext: () => g }; } };

const { Terrain } = await import('../../monde/terrain.js');
const { Voirie, VOIES, voieDe } = await import('../../monde/voirie.js');
const { TAILLE, altitude } = await import('../../monde/relief.js');
const { projeter, simplifier } = await import('../../monde/trace.js');
const { chevauche, nouveau, reglerTrottoirs, versMonde } = await import('../../bati/implantation.js');
const { placeLibre, poserGiratoire } = await import('../../jeu/regles.js');
const { FORMAT } = await import('../../jeu/ville.js');
const { ESSENCES } = await import('../../decor/modeles.js');
reglerTrottoirs((s) => voieDe(s).trottoir);

const LON = -0.1552, LAT = 47.1322, KX = 111320 * Math.cos((LAT * Math.PI) / 180), KZ = 111200;
const carte = { graine: 3, riviere: true, lieu: 'montreuil-bellay' };
const DEMI = TAILLE / 2, ar = (v) => Math.round(v * 100) / 100;
const xz = (q) => [ar((q.lon - LON) * KX), ar(-(q.lat - LAT) * KZ)];
const dedans = ([x, z], m = 0) => Math.abs(x) < DEMI - m && Math.abs(z) < DEMI - m;
/** Tirage lié au sol : le même relevé redonne la même ville. */
const hasard = (x, z, n = 0) => { const s = Math.sin(Math.round(x * 2) * 12.9898 + Math.round(z * 2) * 78.233 + n * 37.719) * 43758.5453; return s - Math.floor(s); };

const elements = JSON.parse(readFileSync(process.argv[2])).elements.map((e) => ({ t: e.tags ?? {}, pts: e.type === 'node' ? [xz(e)] : e.geometry?.map(xz) })).filter((e) => e.pts?.length);
const ville = { format: FORMAT, nom: 'Montreuil-Bellay', carte, heure: 'midi', suivant: 1, routes: [], batiments: [], arbres: [], objets: [], sols: [] };

const contient = (pts, x, z) => {
  let d = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) if ((pts[i][1] > z) !== (pts[j][1] > z) && x < ((pts[j][0] - pts[i][0]) * (z - pts[i][1])) / (pts[j][1] - pts[i][1]) + pts[i][0]) d = !d;
  return d;
};
const milieu = (pts) => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];

// --- Rues -------------------------------------------------------------------
const TYPES = { tertiary: 'rue', residential: 'rue', living_street: 'ruelle', pedestrian: 'ruelle', service: 'ruelle', path: 'chemin', cycleway: 'chemin' };
const cle = (p) => p.join();
let voies = elements.filter(({ t, pts }) => TYPES[t.highway] && !t.junction && pts.length > 1 && t.area !== 'yes' && !(t.highway === 'service' && (t.service || !t.name)) && cle(pts[0]) !== cle(pts.at(-1)))
  .map(({ t, pts }) => ({ type: TYPES[t.highway], pts }));
const usages = new Map();
for (const v of voies) for (const p of v.pts) usages.set(cle(p), (usages.get(cle(p)) ?? 0) + 1);
// Deux tronçons de même type qui se suivent sans carrefour ne font qu'une rue.
for (let encore = true; encore;) {
  encore = false;
  recherche: for (const a of voies) for (const b of voies) {
    if (a === b || a.type !== b.type) continue;
    for (const pb of [b.pts, [...b.pts].reverse()]) {
      if (cle(a.pts.at(-1)) !== cle(pb[0]) || usages.get(cle(pb[0])) !== 2) continue;
      a.pts = [...a.pts, ...pb.slice(1)];
      voies = voies.filter((v) => v !== b);
      encore = true;
      break recherche;
    }
  }
}
for (const v of voies) {
  // Les nœuds partagés survivent à la simplification : c'est là que les rues se croisent.
  let net = [v.pts[0]], debut = 0;
  for (let i = 1; i < v.pts.length; i++) if (i === v.pts.length - 1 || usages.get(cle(v.pts[i])) > 1) { net.push(...simplifier(v.pts.slice(debut, i + 1), 0.4).slice(1)); debut = i; }
  // Rognée au plateau, morceau par morceau.
  let morceau = [];
  const finir = () => { if (morceau.length > 1 && Math.hypot(morceau[0][0] - morceau.at(-1)[0], morceau[0][1] - morceau.at(-1)[1]) > 8) ville.routes.push({ id: ville.suivant++, type: v.type, pts: morceau }); morceau = []; };
  const limite = (a, b) => { let bas = 0, haut = 1; for (let k = 0; k < 20; k++) { const m = (bas + haut) / 2; if (dedans([a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m], 3)) bas = m; else haut = m; } return [ar(a[0] + (b[0] - a[0]) * bas), ar(a[1] + (b[1] - a[1]) * bas)]; };
  net.forEach((p, i) => {
    const q = net[i - 1], ici = dedans(p, 3), avant = q && dedans(q, 3);
    if (ici && q && !avant) morceau.push(limite(p, q));
    if (ici) morceau.push(p);
    if (!ici && avant) { morceau.push(limite(q, p)); finir(); }
  });
  finir();
}
const ronds = elements.filter(({ t }) => t.junction === 'roundabout').map((e) => milieu(e.pts)).filter((c) => dedans(c, 16));
ronds.filter((c, i) => ronds.findIndex((d) => Math.hypot(c[0] - d[0], c[1] - d[1]) < 25) === i).forEach(([x, z]) => poserGiratoire(ville, ar(x), ar(z)));

const scene = new THREE.Scene(), terrain = new Terrain({ THREE, scene, carte }), voirie = new Voirie({ THREE, scene, terrain });
voirie.reconstruire(ville.routes);
voirie.border([]);
const lieu = { rive: (...a) => voirie.rive(...a), surChaussee: (...a) => voirie.surChaussee(...a), eauEn: (...a) => terrain.eauEn(...a), dedans: (...a) => terrain.dedans(...a) };

// --- Bâtiments ----------------------------------------------------------------
/** Couvre une emprise de rectangles pleins, dans l'axe de son plus petit rectangle englobant. */
function rectangles(pts, plusLong = 18) {
  let axe = 0, mieux = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]), c = Math.cos(a), s = Math.sin(a);
    const u = pts.map((p) => p[0] * c + p[1] * s), v = pts.map((p) => -p[0] * s + p[1] * c);
    const aire = (Math.max(...u) - Math.min(...u)) * (Math.max(...v) - Math.min(...v));
    if (aire < mieux) { mieux = aire; axe = a; }
  }
  const c = Math.cos(axe), s = Math.sin(axe), pas = 0.5;
  const plan = pts.map((p) => [p[0] * c + p[1] * s, -p[0] * s + p[1] * c]);
  const u0 = Math.min(...plan.map((p) => p[0])), v0 = Math.min(...plan.map((p) => p[1]));
  const nu = Math.max(1, Math.round((Math.max(...plan.map((p) => p[0])) - u0) / pas)), nv = Math.max(1, Math.round((Math.max(...plan.map((p) => p[1])) - v0) / pas));
  const plein = Array.from({ length: nv }, (_, j) => Array.from({ length: nu }, (_, i) => contient(plan, u0 + (i + 0.5) * pas, v0 + (j + 0.5) * pas)));
  const serrer = ([a, b, d, e]) => {
    let r = [Infinity, -1, Infinity, -1], n = 0;
    for (let j = d; j < e; j++) for (let i = a; i < b; i++) if (plein[j][i]) { n++; r = [Math.min(r[0], i), Math.max(r[1], i + 1), Math.min(r[2], j), Math.max(r[3], j + 1)]; }
    return { r, n, aire: n ? (r[1] - r[0]) * (r[3] - r[2]) : 0 };
  };
  const sortie = [];
  const couper = (boite) => {
    const { r, n, aire } = serrer(boite);
    if (n * pas * pas < 14) return;
    const l = r[1] - r[0], p = r[3] - r[2];
    if (n / aire < 0.8) {
      let choix = null;
      for (const [k, de, a] of [[0, r[0], r[1]], [2, r[2], r[3]]]) for (let x = de + 6; x <= a - 6; x += 2) {
        const m = [...r], q = [...r]; m[k + 1] = x; q[k] = x;
        const cout = serrer(m).aire + serrer(q).aire;
        if (!choix || cout < choix.cout) choix = { cout, m, q };
      }
      if (choix && choix.cout < aire * 0.94) { couper(choix.m); couper(choix.q); return; }
    }
    // Une barre plus longue qu'une maison en est plusieurs.
    const parts = Math.ceil((Math.max(l, p) * pas) / plusLong);
    for (let k = 0; k < parts; k++) {
      const m = [...r], i = l >= p ? 0 : 2, t = (r[i + 1] - r[i]) / parts;
      m[i] = r[i] + t * k; m[i + 1] = r[i] + t * (k + 1);
      const u = u0 + ((m[0] + m[1]) / 2) * pas, v = v0 + ((m[2] + m[3]) / 2) * pas;
      sortie.push({ x: u * c - v * s, z: u * s + v * c, axe, u: (m[1] - m[0]) * pas, v: (m[3] - m[2]) * pas });
    }
  };
  couper([0, nu, 0, nv]);
  return sortie;
}

/** Tourne un rectangle vers la rue, ou vers `face` quand l'édifice a la sienne. */
function orienter(q, face = null) {
  let mieux = null;
  for (let k = 0; k < 4; k++) {
    const a = q.axe + (k * Math.PI) / 2, dx = Math.cos(a), dz = Math.sin(a), p = k % 2 ? q.v : q.u, l = k % 2 ? q.u : q.v;
    const rive = face ? null : lieu.rive(q.x + (dx * p) / 2, q.z + (dz * p) / 2, 60);
    const note = face ? -(dx * face[0] + dz * face[1]) : (rive ? rive.distance - rive.demi : 60) + (l < 5 ? 4 : 0);
    if (!mieux || note < mieux.note) mieux = { note, l, p, rot: Math.atan2(dx, dz) };
  }
  return { x: q.x, z: q.z, ...mieux };
}

/** Points d'un rectangle qui mordent sur une rue, l'eau, le bord ou un voisin. */
function morsures(b, voisins) {
  let n = 0;
  const nl = Math.ceil(b.l / 1.5), np = Math.ceil(b.p / 1.5);
  for (let i = 0; i <= nl; i++) for (let j = 0; j <= np; j++) {
    const q = versMonde(b, (i / nl - 0.5) * b.l, (j / np - 0.5) * b.p);
    if (!lieu.dedans(q.x, q.z, 3) || lieu.eauEn(q.x, q.z, 0.8) || lieu.surChaussee(q.x, q.z, 0.35)) n++;
  }
  return n + voisins.filter((o) => chevauche(b, o, 0.5)).length * 3;
}

/** Rogne côté par côté jusqu'à tenir ; `null` s'il n'en reste pas un bâtiment. */
function ajuster(b, lMin, pMin) {
  const voisins = ville.batiments.filter((o) => Math.hypot(o.x - b.x, o.z - b.z) < 45);
  for (let mal = morsures(b, voisins), tours = 0; mal; tours++) {
    let mieux = null;
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = versMonde(b, i * -0.3, j * -0.3), e = { ...b, x: c.x, z: c.z, l: b.l - Math.abs(i) * 0.6, p: b.p - Math.abs(j) * 0.6 };
      if (e.l < lMin || e.p < pMin) continue;
      const n = morsures(e, voisins);
      if (!mieux || n < mieux.n) mieux = { e, n };
    }
    if (!mieux || tours > 25) return null;
    b = mieux.e; mal = mieux.n;
  }
  return b;
}

const COMMERCES = { bar: 'cafe', restaurant: 'cafe', bakery: 'boulangerie', pharmacy: 'pharmacie', convenience: 'epicerie', cheese: 'epicerie', farm: 'epicerie', wine: 'epicerie' };
const reperes = elements.filter((e) => e.pts.length === 1).map((e) => ({ type: COMMERCES[e.t.shop] ?? COMMERCES[e.t.amenity] ?? { townhall: 'mairie', school: 'ecole' }[e.t.amenity], p: e.pts[0] })).filter((r) => r.type && dedans(r.p));
const emprises = elements.filter(({ t, pts }) => t.building && !['roof', 'ruins', 'no'].includes(t.building) && pts.length > 3 && dedans(milieu(pts), 5) && t.historic !== 'citywalls' && !/Enceinte/.test(t.name ?? ''))
  .map((e) => ({ ...e, aire: Math.abs(e.pts.reduce((s, p, i, l) => { const q = l.at(i - 1); return s + q[0] * p[1] - p[0] * q[1]; }, 0)) / 2 }))
  .filter((e) => e.aire > 28).sort((a, b) => b.aire - a.aire);
const edifice = (t) => (t.building === 'church' ? 'eglise' : t.historic === 'castle' ? 'chateau' : null);

const morceaux = [];
for (const e of emprises) {
  const genre = edifice(e.t);
  if (genre === 'eglise') { const [q] = rectangles(e.pts, 200).sort((a, b) => b.u * b.v - a.u * a.v); morceaux.push({ genre, ...orienter(q, [-1, 0]) }); continue; }
  for (const q of rectangles(e.pts, genre ? 30 : 18)) {
    // Le château montre ses fenêtres à la ville et à la rivière.
    const m = { genre, ...orienter(q, genre && [0, 1]) };
    // Trop profonde, une maison se couvrirait d'un toit démesuré : elle devient deux corps dos à dos.
    if (genre || m.p <= 12.5) morceaux.push(m);
    else for (const s of [1, -1]) { const c = versMonde(m, 0, (s * m.p) / 4); morceaux.push({ ...m, x: c.x, z: c.z, p: m.p / 2, rot: s > 0 ? m.rot : m.rot + Math.PI }); }
  }
}
// Deux corps à tours suffisent à la silhouette ; les autres ailes restent nues, sinon les tours se chevauchent.
const ailes = morceaux.filter((m) => m.genre === 'chateau' && m.l > 14 && m.p > 10).sort((a, b) => b.l * b.p - a.l * a.p || a.x - b.x);
for (const a of ailes) a.tours = ailes.filter((b) => b.tours).length < 2 && ailes.every((b) => !b.tours || Math.hypot(a.x - b.x, a.z - b.z) > 35);
morceaux.sort((a, b) => !!b.genre - !!a.genre || b.l * b.p - a.l * a.p);
for (const r of reperes) {
  const proche = morceaux.filter((m) => !m.genre && !m.repere && m.l >= ({ mairie: 11, ecole: 14 }[r.type] ?? 5.5)).map((m) => ({ m, d: Math.hypot(m.x - r.p[0], m.z - r.p[1]) })).sort((a, b) => a.d - b.d)[0];
  if (proche?.d < (['mairie', 'ecole'].includes(r.type) ? 40 : 14)) proche.m.repere = r.type;
}
let ecartes = 0;
for (const m of morceaux) {
  const b0 = ajuster({ x: m.x, z: m.z, rot: m.rot, l: m.l, p: m.p }, m.genre ? 8 : 4.2, m.genre ? 8 : 4.2);
  if (!b0 || b0.l * b0.p < 24) { ecartes++; continue; }
  const rive = lieu.rive(b0.x, b0.z, 40), surRue = rive && rive.distance - rive.demi < b0.p / 2 + 3.5;
  if (!surRue && !m.genre && b0.l * b0.p < 45) { ecartes++; continue; }
  const graine = 1 + Math.floor(hasard(b0.x, b0.z, 1) * 24);
  const type = m.genre === 'chateau' ? (m.tours ? 'chateau' : 'immeuble') : m.genre
    ?? (m.repere)
    ?? (b0.l > 11 ? (b0.p < 7.5 ? 'longere' : 'immeuble') : b0.l < 6.4 ? 'mitoyenne' : 'ville');
  const n = nouveau(type, graine);
  // Les remises de fond de cour restent plus basses que les maisons sur rue.
  const niveaux = ['ville', 'mitoyenne', 'immeuble'].includes(type) ? (surRue || m.genre ? Math.min(n.niveaux, 2) : 1) : n.niveaux;
  // Tuffeau et ardoise dominent ici ; la tuile y fait exception.
  const maison = ['ville', 'mitoyenne', 'immeuble', 'longere'].includes(type);
  ville.batiments.push({ ...n, id: ville.suivant++, x: ar(b0.x), z: ar(b0.z), rot: ar(b0.rot), l: Math.round(b0.l * 5) / 5, p: Math.round(b0.p * 5) / 5, niveaux,
    ...(maison && { mur: [0, 1, 0, 3][graine % 4], toit: hasard(b0.x, b0.z, 2) < 0.72 ? 0 : n.toit }), ...(m.genre && { toit: 0, mur: 0 }), libre: !surRue });
}

// --- Sols et arbres -----------------------------------------------------------
const surface = (type, pts) => {
  const net = simplifier(pts.slice(0, -1), 0.5).map(([x, z]) => [ar(Math.max(-DEMI + 1, Math.min(DEMI - 1, x))), ar(Math.max(-DEMI + 1, Math.min(DEMI - 1, z)))]);
  if (net.length > 2) ville.sols.push({ type, plein: true, r: 4, rot: 0.3, pts: net });
};
const ferme = (e) => e.pts.length > 3 && cle(e.pts[0]) === cle(e.pts.at(-1)) && dedans(milieu(e.pts), 5);
for (const e of elements.filter(ferme)) {
  if (e.t.landuse === 'vineyard') surface('vigne', e.pts);
  else if (e.t.amenity === 'parking') surface('parking', e.pts);
  else if (e.t.highway === 'pedestrian' || e.t.place === 'square') surface('place', e.pts);
}

const arbre = (k, x, z) => {
  const e = ESSENCES[k];
  if (!dedans([x, z], 4) || altitude(x, z, carte) < 0.9 || !placeLibre(ville, lieu, x, z, e.r)) return;
  ville.arbres.push({ k, x: ar(x), z: ar(z), h: ar(e.h[0] + hasard(x, z, 3) * (e.h[1] - e.h[0])), r: ar(hasard(x, z, 4) * 6.28) });
};
const essence = (x, z, liste) => liste[Math.floor(hasard(x, z, 5) * liste.length)];
for (const { t, pts } of elements) {
  if (t.natural === 'tree') arbre(essence(...pts[0], ['tilleul', 'tilleul', 'chene', 'cerisier']), ...pts[0]);
  if (t.natural === 'tree_row') for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8));
    for (let k = 0; k <= n; k++) arbre('tilleul', a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n);
  }
}
const bois = elements.filter((e) => (e.t.natural === 'wood' || e.t.landuse === 'forest') && e.pts.length > 3);
for (let i = -DEMI; i < DEMI; i += 7) for (let j = -DEMI; j < DEMI; j += 7) {
  const x = i + hasard(i, j, 6) * 6, z = j + hasard(i, j, 7) * 6;
  if (bois.some((e) => contient(e.pts, x, z))) arbre(essence(x, z, ['chene', 'chene', 'tilleul', 'bouleau', 'buisson']), x, z);
  else if (altitude(x, z, carte) < 2.5 && hasard(i, j, 8) < 0.3) arbre(essence(x, z, ['saule', 'peuplier', 'buisson']), x, z);
}

ville.vue = { x: 10, z: -40, distance: 330, azimut: 0.35, bascule: 0 };
const compte = {};
for (const b of ville.batiments) compte[b.type] = (compte[b.type] ?? 0) + 1;
console.error({ emprises: emprises.length, morceaux: morceaux.length, ecartes, batiments: ville.batiments.length, compte, routes: ville.routes.length, arbres: ville.arbres.length, sols: ville.sols.length, formes: new Set(ville.batiments.map((b) => [b.type, b.l, b.p, b.niveaux, b.mur, b.toit, b.volet, b.graine].join())).size });
process.stdout.write(`/*
 * Centre de Montreuil-Bellay, produit par scripts/lieu/ville.mjs : ne pas
 * modifier à la main. © les contributeurs d'OpenStreetMap (ODbL).
 */
export const VILLE = ${JSON.stringify(ville)};
`);
