/*
 * implantation — où se pose un bâtiment, et quelle parcelle il reçoit.
 *
 * La parcelle vient de la rue : façade parallèle à la rive, recul propre au
 * type, profondeur jusqu'au premier obstacle. Il n'y a pas de cadastre
 * enregistré : une parcelle se recalcule de son bâtiment et de ses voisins,
 * donc déplacer une rue ou une maison ne laisse jamais de lot orphelin.
 *
 * Module pur : `lieu` fournit `rive`, `surChaussee`, `eauEn`, `dedans`.
 */
import { CATALOGUE } from './catalogue.js';
import { pointSur } from '../monde/voirie.js';
import { randomStream as suite } from '../moteur/core/groundSeed.js';

/** Portée au-delà de laquelle un bâtiment n'est plus « le long » d'une rue. */
const PORTEE_RUE = 11;
/** Glissement consenti le long de la rue pour trouver la place, en mètres. */
const GLISSE = 13;

/** Axes d'un rectangle tourné : `x` le long de la façade, `z` vers la rue. */
export const axes = (rot) => ({ xx: Math.cos(rot), xz: -Math.sin(rot), zx: Math.sin(rot), zz: Math.cos(rot) });

export function versMonde(b, x, z) {
  const a = axes(b.rot);
  return { x: b.x + a.xx * x + a.zx * z, z: b.z + a.xz * x + a.zz * z };
}
export function versLocal(b, x, z) {
  const a = axes(b.rot), dx = x - b.x, dz = z - b.z;
  return { x: dx * a.xx + dz * a.xz, z: dx * a.zx + dz * a.zz };
}

/** Emprise qu'un bâtiment réserve : lui, ses passages latéraux et un peu de fond. */
export function emprise(b, marge = 0) {
  const t = CATALOGUE[b.type];
  const devant = Math.min(t.retrait, 4), arriere = t.cote ? 2 : 0.5;
  const c = versMonde(b, 0, (devant - arriere) / 2);
  return { x: c.x, z: c.z, rot: b.rot, l: b.l + t.cote * 2 + marge * 2, p: b.p + devant + arriere + marge * 2 };
}

const coins = (r) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => versMonde(r, (i * r.l) / 2, (j * r.p) / 2));

/** Chevauchement de deux rectangles tournés (axes séparateurs), `jeu` mètres tolérés. */
export function chevauche(a, b, jeu = 0.12) {
  const r = Math.hypot(a.l, a.p) / 2 + Math.hypot(b.l, b.p) / 2;
  if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 > r * r) return false;
  const ca = coins(a), cb = coins(b);
  for (const rot of [a.rot, a.rot + Math.PI / 2, b.rot, b.rot + Math.PI / 2]) {
    const ux = Math.cos(rot), uz = -Math.sin(rot);
    const bornes = (c) => { const v = c.map((p) => p.x * ux + p.z * uz); return [Math.min(...v), Math.max(...v)]; };
    const [a0, a1] = bornes(ca), [b0, b1] = bornes(cb);
    if (Math.min(a1, b1) - Math.max(a0, b0) <= jeu) return false;
  }
  return true;
}

/** Vrai si un rectangle tient sur la terre ferme, hors des rues et des voisins. */
export function estLibre(b, lieu, autres) {
  const r = { x: b.x, z: b.z, rot: b.rot, l: b.l, p: b.p };
  const nl = Math.ceil(b.l / 3), np = Math.ceil(b.p / 3);
  for (let i = 0; i <= nl; i++) {
    for (let j = 0; j <= np; j++) {
      if (i && i < nl && j && j < np && (i + j) % 2) continue;
      const q = versMonde(r, (i / nl - 0.5) * b.l, (j / np - 0.5) * b.p);
      if (!lieu.dedans(q.x, q.z, 3) || lieu.eauEn(q.x, q.z, 0.8) || lieu.surChaussee(q.x, q.z, 0.35)) return false;
    }
  }
  const e = emprise(b);
  return !autres.some((o) => o.id !== b.id && chevauche(e, emprise(o)));
}

/** Pose un bâtiment à l'abscisse `s` d'une rive. */
function surRive(b, segment, s, cote) {
  const t = CATALOGUE[b.type];
  const q = pointSur(segment, s);
  const nx = -q.tz * cote, nz = q.tx * cote;
  const trottoir = lieuTrottoir(segment);
  const f = segment.halfWidth + trottoir + t.retrait + b.p / 2;
  return { ...b, x: q.x + nx * f, z: q.z + nz * f, rot: Math.atan2(-nx, -nz), libre: false };
}
let lieuTrottoir = () => 2;
/** L'implantation ne connaît pas les types de voie : la voirie lui dit ses trottoirs. */
export const reglerTrottoirs = (f) => { lieuTrottoir = f; };

/**
 * Cherche la meilleure place d'un bâtiment près d'un point visé.
 *
 * Près d'une rue : aligné sur elle, collé au voisin si l'entre-deux est
 * infime, sinon glissé jusqu'à la première place libre — quitte à se
 * rétrécir pour combler une dent creuse. Ailleurs : posé librement.
 *
 * @returns {{b:Object, ok:boolean}}
 */
export function implanter(b, x, z, lieu, autres, { glisse = GLISSE, retrecir = true } = {}) {
  const t = CATALOGUE[b.type];
  const rive = lieu.rive(x, z, 45);
  const devant = rive ? rive.demi + lieuTrottoir(rive.segment) + t.retrait : 0;
  if (!rive || rive.distance > devant + b.p + PORTEE_RUE) {
    const pose = { ...b, x, z, libre: true };
    return { b: pose, ok: estLibre(pose, lieu, autres) };
  }

  const longueur = rive.segment.path[rive.segment.path.length - 1].distance;
  const voisins = autres.filter((o) => o.id !== b.id && Math.hypot(o.x - x, o.z - z) < 45);
  const largeurs = [b.l];
  if (retrecir) for (let l = b.l - 0.6; l >= t.l[0]; l -= 0.6) largeurs.push(l);
  const essai = (s, l) => {
    if (s < 0 || s > longueur) return null;
    const pose = surRive({ ...b, l }, rive.segment, s, rive.cote);
    return estLibre(pose, lieu, voisins) ? pose : null;
  };

  let trouve = null, ecart = 0;
  recherche: for (let d = 0; d <= glisse; d += 0.5) {
    for (const l of largeurs) {
      // Une maison ne rétrécit que là où on l'a voulue, pas pour grappiller plus loin.
      if (l !== b.l && d > b.l / 2) break;
      for (const sens of d ? [1, -1] : [0]) {
        const pose = essai(rive.s + d * (sens || 1), l);
        if (pose) { trouve = pose; ecart = d * (sens || 1); break recherche; }
      }
    }
  }
  if (!trouve) return { b: surRive(b, rive.segment, Math.min(longueur, Math.max(0, rive.s)), rive.cote), ok: false };

  // Aimant : on avance vers le voisin tant que la place reste libre, et on s'y colle.
  if (voisins.length) {
    for (const sens of ecart ? [-Math.sign(ecart)] : [1, -1]) {
      let s = rive.s + ecart, pose = trouve, parcouru = 0, bute = false;
      while (parcouru < 3.2) {
        const suivant = essai(s + sens * 0.1, trouve.l);
        if (!suivant) { bute = voisins.some((o) => chevauche(emprise(surRive({ ...b, l: trouve.l }, rive.segment, Math.min(longueur, Math.max(0, s + sens * 0.1)), rive.cote)), emprise(o))); break; }
        pose = suivant; s += sens * 0.1; parcouru += 0.1;
      }
      if (bute) { trouve = pose; break; }
    }
  }
  return { b: trouve, ok: true };
}

/** Un bâtiment neuf du type voulu, avec ses variations tirées de sa graine. */
export function nouveau(type, graine) {
  const t = CATALOGUE[type], r = suite(graine);
  const pris = (liste) => liste[Math.floor(r() * liste.length)];
  const [min, usuel, max] = t.l;
  return {
    type, graine, rot: 0, x: 0, z: 0, p: t.p,
    l: Math.round((usuel + (r() - 0.5) * 0.7 * Math.min(max - usuel, usuel - min) * 2) * 10) / 10,
    niveaux: t.niveaux[1] < t.niveaux[2] && r() > 0.82 ? t.niveaux[1] + 1 : t.niveaux[1] > t.niveaux[0] && t.cote === 0 && t.groupe === 'Maisons' && r() > 0.8 ? t.niveaux[1] - 1 : t.niveaux[1],
    mur: pris(t.murs), toit: pris(t.toits), volet: pris(t.volets),
  };
}

/**
 * La parcelle d'un bâtiment, dans son repère : `{x0, x1, z0, z1}`, `z1` à la
 * rive de la rue, `z0` au fond. Les côtés et le fond reculent devant les
 * rues, l'eau, le bord du monde et les bâtiments voisins.
 */
export function parcelle(b, lieu, autres) {
  const t = CATALOGUE[b.type];
  if (!t.parcelle) return null;
  const x1 = b.l / 2 + t.cote, voisins = autres.filter((o) => o.id !== b.id && Math.hypot(o.x - b.x, o.z - b.z) < 60);
  const occupe = (x, z) => {
    const q = versMonde(b, x, z);
    if (!lieu.dedans(q.x, q.z, 1) || lieu.eauEn(q.x, q.z, 0.9) || lieu.surChaussee(q.x, q.z, 1.4)) return true;
    return voisins.some((o) => { const v = versLocal(o, q.x, q.z), e = CATALOGUE[o.type]; return Math.abs(v.x) < o.l / 2 + e.cote * 0.5 && Math.abs(v.z) < o.p / 2 + 0.6; });
  };
  let fond = 0;
  while (fond < t.fond && ![-x1 + 0.4, -x1 / 2, 0, x1 / 2, x1 - 0.4].some((x) => occupe(x, -b.p / 2 - fond - 1))) fond += 1;
  // Deux jardins dos à dos se partagent le cœur d'îlot.
  for (const o of voisins) {
    const v = versLocal(b, o.x, o.z), e = CATALOGUE[o.type];
    if (!e.parcelle || Math.abs(v.x) > (b.l + o.l) / 2 || v.z > -b.p / 2 || Math.cos(o.rot - b.rot) > -0.4) continue;
    fond = Math.min(fond, Math.max(0, (-b.p / 2 - v.z - o.p / 2) / 2));
  }
  return { x0: -x1, x1, z0: -b.p / 2 - fond, z1: b.p / 2 + t.retrait, fond };
}
