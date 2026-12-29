/*
 * regles — ce qu'un geste fait aux données de la ville : ce qu'une rue
 * traverse, ce qu'une gomme emporte, où se range un lampadaire. Module pur.
 */
import { anneau, evider, projeter, simplifier, courber, longueur, dansForme } from '../monde/trace.js';
import { SOLS } from '../monde/solPeint.js';
import { versLocal, emprise } from '../bati/implantation.js';
import { VOIES, RAYON_GIRATOIRE } from '../monde/voirie.js';
import { OBJETS, ESSENCES } from '../decor/modeles.js';

const demi = (type) => VOIES[type]?.demi ?? 2.6;

/** Retire arbres, objets et bâtiments sous une rue. @returns {number} bâtiments retirés */
export function degager(ville, pts, type) {
  const d = demi(type), libre = (e, m) => projeter(pts, e.x, e.z).d > m;
  ville.arbres = ville.arbres.filter((a) => libre(a, d + 1.6));
  ville.objets = ville.objets.filter((o) => (o.k === 'voiture' || OBJETS[o.k]?.aligne ? libre(o, d + 0.2) : libre(o, d + (OBJETS[o.k]?.r ?? 1))));
  const avant = ville.batiments.length;
  ville.batiments = ville.batiments.filter((b) => {
    if (projeter(pts, b.x, b.z).d > Math.hypot(b.l, b.p) / 2 + d) return true;
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, c] = [pts[i], pts[i + 1]], n = Math.max(1, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1])));
      for (let k = 0; k <= n; k++) {
        const q = versLocal(b, a[0] + ((c[0] - a[0]) * k) / n, a[1] + ((c[1] - a[1]) * k) / n);
        if (Math.abs(q.x) < b.l / 2 + d - 0.1 && Math.abs(q.z) < b.p / 2 + d - 0.1) return false;
      }
    }
    return true;
  });
  return avant - ville.batiments.length;
}

export function ajouterRoute(ville, pts, type) {
  ville.routes.push({ id: ville.suivant++, type, pts });
  return degager(ville, pts, type);
}

/** Pose un rond-point : les rues qu'il recouvre s'arrêtent sur l'anneau, les bouts voisins le rejoignent. */
export function poserGiratoire(ville, x, z) {
  const r = RAYON_GIRATOIRE;
  ville.routes = ville.routes.flatMap((o) => evider(o.pts, x, z, r).map((pts) => (pts === o.pts ? o : { ...o, id: ville.suivant++, pts })));
  const pts = anneau(x, z, r).map((p) => p.map((v) => Math.round(v * 100) / 100));
  ville.routes.push({ id: ville.suivant++, type: 'giratoire', pts, centre: [x, z] });
  ville.arbres = ville.arbres.filter((a) => Math.hypot(a.x - x, a.z - z) > r + 4);
  ville.objets = ville.objets.filter((a) => Math.hypot(a.x - x, a.z - z) > r + 4);
  return degager(ville, pts, 'giratoire');
}

/** Le meilleur centre d'un rond-point près d'un point : sur la rue voisine, au bout si l'on est au bout. */
export function centreGiratoire(ville, x, z) {
  let mieux = null;
  for (const o of ville.routes) {
    if (o.type === 'giratoire') continue;
    const p = projeter(o.pts, x, z);
    for (const b of [o.pts[0], o.pts[o.pts.length - 1]]) { const d = Math.hypot(b[0] - x, b[1] - z); if (d < 12 && (!mieux || d - 6 < mieux.d)) mieux = { x: b[0], z: b[1], d: d - 6 }; }
    if (p.d < 12 && (!mieux || p.d < mieux.d)) mieux = p;
  }
  return mieux ? { x: mieux.x, z: mieux.z } : { x, z };
}

/** Gomme en disque. @returns {boolean} vrai si quelque chose est parti */
export function gommer(ville, x, z, r, { routes = true } = {}) {
  const avant = JSON.stringify([ville.arbres.length, ville.objets.length, ville.batiments.length, ville.sols.length]);
  ville.arbres = ville.arbres.filter((a) => Math.hypot(a.x - x, a.z - z) > r + 0.6);
  ville.objets = ville.objets.filter((o) => Math.hypot(o.x - x, o.z - z) > r + (OBJETS[o.k]?.r ?? 1) * 0.6);
  ville.batiments = ville.batiments.filter((b) => { const q = versLocal(b, x, z); return Math.abs(q.x) > b.l / 2 || Math.abs(q.z) > b.p / 2; });
  let change = avant !== JSON.stringify([ville.arbres.length, ville.objets.length, ville.batiments.length, ville.sols.length]);
  if (!routes) return change;
  ville.routes = ville.routes.flatMap((o) => {
    if (projeter(o.pts, x, z).d > Math.max(r, demi(o.type))) return [o];
    change = true;
    // Un anneau entamé n'est plus un rond-point : il part d'un bloc.
    if (o.type === 'giratoire') return [];
    return evider(o.pts, x, z, Math.max(r, demi(o.type) + 0.5), 9).map((pts) => ({ ...o, id: ville.suivant++, pts }));
  });
  return change;
}

/** Retire le sol peint le plus haut sous le point. */
export function gommerSol(ville, x, z) {
  for (let i = ville.sols.length - 1; i >= 0; i--) if (dansForme(ville.sols[i], x, z)) { ville.sols.splice(i, 1); return true; }
  return false;
}

/** Ajoute un sol ; une culture ou un parking défriche ce qu'il couvre, une place garde ses arbres. */
export function ajouterSol(ville, sol) {
  ville.sols.push(sol);
  if (SOLS[sol.type]?.culture || ['labour', 'parking'].includes(sol.type)) ville.arbres = ville.arbres.filter((a) => !dansForme(sol, a.x, a.z));
}

/** Un geste de pinceau : une boucle remplit une surface, une ligne trace une bande. */
export function solDepuisTrace(type, brut, tangente = null) {
  if (brut.length === 1) brut = [brut[0], [brut[0][0] + 0.1, brut[0][1]]];
  const l = longueur(brut), a = brut[0], b = brut[brut.length - 1], corde = Math.hypot(a[0] - b[0], a[1] - b[1]);
  const plein = l > 18 && corde < Math.max(7, l * 0.3);
  let pts = simplifier(brut, 0.8);
  if (plein) {
    if (Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) > 1) pts.push(pts[0]);
    pts = courber(pts, 3).slice(0, -1);
  } else pts = courber(pts, 3);
  let sens = tangente;
  if (!sens) {
    let long = 0;
    const gros = simplifier(brut, 3);
    for (let i = 1; i < gros.length; i++) { const dx = gros[i][0] - gros[i - 1][0], dz = gros[i][1] - gros[i - 1][1], d = Math.hypot(dx, dz); if (d > long) { long = d; sens = { x: dx, z: dz }; } }
  }
  return { type, plein, r: 4, rot: sens ? Math.round(Math.atan2(sens.x, sens.z) * 100) / 100 : 0, pts: pts.map((p) => p.map((v) => Math.round(v * 100) / 100)) };
}

/** Pose d'un objet : rangé le long de la rue voisine s'il s'aligne, sinon où l'on touche. */
export function rangerObjet(k, x, z, rot, lieu) {
  const t = OBJETS[k], rive = t.aligne ? lieu.rive(x, z, 14) : null;
  if (rive && rive.distance < rive.demi + rive.voie.trottoir + 3) {
    const nx = -rive.tz * rive.cote, nz = rive.tx * rive.cote, bord = rive.voie.bordure === true ? 0.35 : 0;
    const e = rive.demi + Math.min(t.rive + (k === 'voiture' ? 0 : bord), Math.max(0.5, rive.voie.trottoir + (t.r > 1.5 ? 2 : -0.3)));
    // Une voiture se range dans le sens de la circulation, le reste regarde la chaussée.
    const face = k === 'voiture' ? Math.atan2(rive.tx * rive.cote, rive.tz * rive.cote) : Math.atan2(-nx, -nz);
    return { k, x: rive.x + nx * e, z: rive.z + nz * e, rot: face };
  }
  return { k, x, z, rot };
}

/** Vrai si un arbre ou un objet de rayon `r` tient là. */
export function placeLibre(ville, lieu, x, z, r, { k = null, saufObjet = null } = {}) {
  if (!lieu.dedans(x, z, 1.5) || lieu.eauEn(x, z, 0.5)) return false;
  if (k !== 'voiture' && lieu.surChaussee(x, z, 0.1)) return false;
  if (ville.batiments.some((b) => { const q = versLocal(b, x, z); return Math.abs(q.x) < b.l / 2 + 0.6 && Math.abs(q.z) < b.p / 2 + 0.6; })) return false;
  if (ville.objets.some((o) => o !== saufObjet && Math.hypot(o.x - x, o.z - z) < Math.min(r, 2.4) + (OBJETS[o.k]?.r ?? 1) * 0.8)) return false;
  return !ville.arbres.some((a) => Math.hypot(a.x - x, a.z - z) < (k ? r + 0.4 : (r + (ESSENCES[a.k]?.r ?? 2)) * 0.55));
}

/** Les arbres et objets sous un bâtiment neuf s'effacent. */
export function degagerBatiment(ville, b) {
  const e = emprise(b), dehors = (o, m) => { const q = versLocal(e, o.x, o.z); return Math.abs(q.x) > e.l / 2 + m || Math.abs(q.z) > e.p / 2 + m; };
  ville.arbres = ville.arbres.filter((a) => dehors(a, a.k === 'buisson' ? 0.3 : 1));
  ville.objets = ville.objets.filter((o) => { const q = versLocal(b, o.x, o.z); return Math.abs(q.x) > b.l / 2 + 0.4 || Math.abs(q.z) > b.p / 2 + 0.4; });
}

