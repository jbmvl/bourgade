/*
 * catalogue — les typologies de la petite ville. Ajouter un bâtiment, c'est
 * ajouter une entrée ici : l'implantation, l'interface, les vignettes et la
 * sauvegarde ne connaissent que ces champs.
 *
 *   l, p        largeur sur rue et profondeur [min, usuel, max]
 *   niveaux     [min, usuel, max]
 *   retrait     recul depuis l'alignement ; `cote` : passage libre de chaque côté
 *               (nul : le bâtiment se colle à ses voisins) ; `fond` : jardin
 *   parcelle    `jardin`, `cour`, `parking`, `parvis` ou nul
 *   cloture     `muret`, `haie`, `grille` ou nul
 *   batir(m, b) pose les volumes ; `b` porte l, p, niveaux, couleurs et tirages
 */
import { srgb } from '../moteur/core/color.js';
import { T, foncer } from './macon.js';

/** Nuanciers. Façades : tuffeau, puis enduits de la région. */
export const FACADES = ['#ece1c6', '#e3d3ae', '#d9c49a', '#f0ebdf', '#dcc9b4', '#d8b69a', '#c9cdc4', '#b9c4cc'];
export const TOITS = [
  { teinte: '#626d79', matiere: 'ardoise' }, { teinte: '#7a838a', matiere: 'ardoise' },
  { teinte: '#b5735a', matiere: 'tuile' }, { teinte: '#a3664f', matiere: 'tuile' },
  { teinte: '#c39072', matiere: 'tuile' }, { teinte: '#8c6555', matiere: 'tuile' },
];
export const VOLETS = ['#7d9aa8', '#5d7f6d', '#a34a3c', '#e9e4d8', '#8b7355', '#56627a', '#9aa884', '#c7a15a'];

const ETAGE = 3.05;

/** Abscisses de `n` travées régulières sur une largeur. */
const travees = (l, n) => Array.from({ length: n }, (_, i) => -l / 2 + (l / n) * (i + 0.5));
const arriere = (m, b, bloc) => m.dans({ z: -b.p / 2, lacet: Math.PI }, bloc);
const facade = (m, b, bloc) => m.dans({ z: b.p / 2 }, bloc);

/** Fenêtres simples à l'arrière, communes aux maisons. */
function dos(m, b, n, { volet = b.volet, porte = true } = {}) {
  arriere(m, b, () => {
    travees(b.l, n).forEach((x, i) => {
      for (let e = 0; e < b.niveaux; e++) {
        if (e === 0 && porte && i === 0) m.porte(x, 1, 2.1, { couleur: volet ?? T.bois, imposte: false });
        else m.fenetre(x, e * ETAGE + 0.95, 0.95, 1.3, { volet, traverses: 1 });
      }
    });
  });
}

function maisonDeVille(m, b) {
  const h = b.niveaux * ETAGE + 0.35;
  m.murs({ l: b.l, p: b.p, h, couleur: b.mur, chaines: b.r[0] > 0.4 ? T.pierre : null, corniche: T.pierre });
  const n = b.l > 8 ? 3 : 2, xs = travees(b.l, n), ip = b.r[1] > 0.5 ? 0 : n - 1;
  facade(m, b, () => {
    xs.forEach((x, i) => {
      for (let e = 0; e < b.niveaux; e++) {
        if (e === 0 && i === ip) m.porte(x, 1.05, 2.25, { couleur: foncer(b.volet, 0.7) });
        else m.fenetre(x, e * ETAGE + (e ? 0.75 : 0.95), 1.05, e ? 1.85 : 1.7, { volet: b.volet, linteau: e > 0 });
      }
    });
    if (b.niveaux > 1) m.plaque(0, ETAGE - 0.02, b.l, 0.2, 0, 0.1, T.pierre);
  });
  dos(m, b, 2);
  const faite = m.toit({ y: h, l: b.l, p: b.p, pente: 1.05, couleur: b.toit, mur: b.mur, debord: 0.28, rive: 0.02 });
  const lucarnes = b.r[2] > 0.35 ? (n === 3 && b.r[3] > 0.5 ? [xs[0], xs[2]] : [n === 3 ? 0 : xs[1 - (ip ? 1 : 0)]]) : [];
  for (const x of lucarnes) m.lucarne(x, h + 0.05, b.p / 2 - 0.45, { toit: b.toit });
  for (const s of b.r[4] > 0.5 ? [-1, 1] : [-1]) m.cheminee(s * (b.l / 2 - 0.55), 0, faite - 1, 2.1, { couleur: b.r[5] > 0.5 ? T.brique : T.pierreOmbre });
}

function maisonMitoyenne(m, b) {
  const h = b.niveaux * 2.8 + 0.3;
  m.murs({ l: b.l, p: b.p, h, couleur: b.mur });
  const cote = b.r[0] > 0.5 ? 1 : -1;
  facade(m, b, () => {
    m.porte(cote * b.l * 0.28, 0.95, 2.1, { couleur: b.volet, imposte: b.r[1] > 0.5 });
    m.fenetre(-cote * b.l * 0.2, 0.9, 1.15, 1.45, { volet: b.volet, traverses: 1 });
    for (let e = 1; e < b.niveaux; e++) for (const x of [-b.l * 0.24, b.l * 0.24]) m.fenetre(x, e * 2.8 + 0.75, 0.95, 1.45, { volet: b.volet, traverses: 1 });
    if (b.r[2] > 0.45) {
      m.plaque(-cote * b.l * 0.2, 0.62, 1.3, 0.2, 0.05, 0.32, T.tuile);
      m.plaque(-cote * b.l * 0.2, 0.8, 1.2, 0.2, 0.08, 0.3, srgb(b.r[3] > 0.5 ? '#c8413a' : '#d877a0'));
    }
  });
  dos(m, b, 2);
  const faite = m.toit({ y: h, l: b.l, p: b.p, pente: b.matToit === 'tuile' ? 0.72 : 0.95, couleur: b.toit, mur: b.mur, debord: 0.3, rive: 0.02 });
  m.cheminee(-cote * (b.l / 2 - 0.5), -0.4, faite - 1.1, 1.9);
}

function longere(m, b) {
  const h = 2.9;
  m.murs({ l: b.l, p: b.p, h, couleur: b.mur, chaines: T.pierre });
  const xs = travees(b.l, 5);
  facade(m, b, () => {
    m.fenetre(xs[0], 0.95, 1, 1.35, { volet: b.volet, traverses: 1 });
    m.porte(xs[1], 1, 2.05, { couleur: b.volet, imposte: false });
    m.fenetre(xs[2], 0.95, 1, 1.35, { volet: b.volet, traverses: 1 });
    // L'ancienne grange, ouverte sur la cour par un grand portail.
    m.plaque((xs[3] + xs[4]) / 2, 0, 2.9, 2.6, 0, 0.08, T.pierre);
    m.plaque((xs[3] + xs[4]) / 2, 0, 2.5, 2.4, 0.02, 0.12, b.volet);
  });
  dos(m, { ...b, niveaux: 1 }, 4);
  const faite = m.toit({ y: h, l: b.l, p: b.p, pente: 0.95, couleur: b.toit, mur: b.mur, debord: 0.35 });
  m.cheminee(-b.l / 2 + 0.6, 0, faite - 1, 1.9);
  m.cheminee(b.l * 0.08, 0, faite - 1, 1.9);
  if (b.r[0] > 0.3) m.lucarne(xs[1], h - 0.1, b.p / 2 - 0.5, { toit: b.toit, l: 1.1, h: 1.3, fond: 1.8 });
}

function pavillon(m, b) {
  // Un volume d'habitation, un garage en décrochement : le lotissement français.
  const s = b.r[0] > 0.5 ? 1 : -1, lg = 3.7, lh = b.l - lg, h = b.niveaux > 1 ? 5.5 : 2.85;
  const xh = (-s * lg) / 2, xg = s * (b.l / 2 - lg / 2), pg = b.p - 2.2;
  m.murs({ x: xh, l: lh, p: b.p, h, couleur: b.mur });
  m.murs({ x: xg, z: -1.1, l: lg, p: pg, h: 2.55, couleur: b.mur });
  m.dans({ x: xh, z: b.p / 2 }, () => {
    m.baie(-lh * 0.22 * s, 0.1, 2.5, 2.15, { huis: T.blanc });
    m.porte(lh * 0.24 * s, 1, 2.1, { couleur: b.volet, cadre: null, imposte: false });
    if (b.niveaux > 1) for (const x of [-lh * 0.25, lh * 0.25]) m.fenetre(x, 3.55, 1.2, 1.2, { cadre: null, huis: T.blanc, traverses: 0, volet: b.volet });
    m.box({ width: 2.1, height: 0.12, depth: 1.3, x: lh * 0.24 * s, y: 2.4, z: 0.6, color: b.toit });
    for (const t of [-1, 1]) m.box({ width: 0.12, height: 2.4, depth: 0.12, x: lh * 0.24 * s + t * 0.95, z: 1.15, color: T.blanc });
  });
  m.dans({ x: xg, z: -1.1 + pg / 2 }, () => {
    m.plaque(0, 0, 2.6, 2.1, 0, 0.06, T.blanc);
    for (let k = 1; k < 5; k++) m.aplat(0, k * 0.42, 2.5, 0.03, 0.065, T.pierreOmbre);
  });
  m.dans({ x: xh, z: -b.p / 2, lacet: Math.PI }, () => {
    m.baie(lh * 0.18, 0.1, 3, 2.15, { huis: T.blanc, vantaux: 3 });
    m.fenetre(-lh * 0.3, 0.95, 1, 1.2, { cadre: null, huis: T.blanc, traverses: 0 });
    if (b.niveaux > 1) for (const x of [-lh * 0.25, lh * 0.25]) m.fenetre(x, 3.55, 1.2, 1.2, { cadre: null, huis: T.blanc, traverses: 0 });
  });
  m.dans({ x: xh - (s * lh) / 2, lacet: (-s * Math.PI) / 2 }, () => m.fenetre(0, 0.95, 1.2, 1.2, { cadre: null, huis: T.blanc, traverses: 0, volet: b.volet }));
  const forme = b.r[1] > 0.45 ? 'croupe' : 'pignon';
  const faite = m.toit({ x: xh, y: h, l: lh, p: b.p, forme, pente: 0.62, couleur: b.toit, mur: b.mur, debord: 0.45, rive: 0.25 });
  m.toit({ x: xg, z: -1.1, y: 2.55, l: lg, p: pg, pente: 0.55, couleur: b.toit, mur: b.mur, debord: 0.35, rive: 0.2 });
  m.cheminee(xh + s * lh * 0.2, -0.9, faite - 1.3, 1.7, { couleur: b.mur, l: 0.6 });
}

function maisonContemporaine(m, b) {
  const s = b.r[0] > 0.5 ? 1 : -1, bois = srgb('#a47c55');
  m.murs({ l: b.l, p: b.p, h: 2.9, couleur: b.mur });
  m.toit({ y: 2.9, l: b.l, p: b.p, forme: 'plat', couleur: b.mur });
  const lh = b.l * 0.56, ph = b.p * 0.8, x = (s * (b.l - lh)) / 2;
  m.murs({ x, z: 0.5, y: 2.9, l: lh, p: ph, h: 2.8, couleur: bois });
  m.toit({ x, z: 0.5, y: 5.7, l: lh, p: ph, forme: 'plat', couleur: T.fer });
  facade(m, b, () => {
    m.baie(-s * b.l * 0.24, 0.1, b.l * 0.36, 2.35, { vantaux: 3 });
    m.porte(s * b.l * 0.06, 1.05, 2.2, { couleur: b.volet, cadre: null, imposte: false });
    m.plaque(s * b.l * 0.31, 0, 2.7, 2.25, 0, 0.06, T.fer);
  });
  m.dans({ x, z: 0.5 + ph / 2 }, () => m.baie(0, 3.5, lh * 0.62, 1.4, { vantaux: 3 }));
  arriere(m, b, () => m.baie(0, 0.1, b.l * 0.6, 2.35, { vantaux: 4 }));
  m.dans({ x, z: 0.5 - ph / 2, lacet: Math.PI }, () => m.baie(0, 3.3, 1.8, 1.7));
}

function immeuble(m, b) {
  const h = b.niveaux * ETAGE + 0.6;
  m.murs({ l: b.l, p: b.p, h, couleur: b.mur, chaines: T.pierre, corniche: T.pierre });
  const n = Math.max(3, Math.round(b.l / 2.9)), xs = travees(b.l, n), milieu = Math.floor(n / 2);
  facade(m, b, () => {
    m.plaque(0, ETAGE + 0.15, b.l + 0.1, 0.24, 0, 0.16, T.pierre);
    xs.forEach((x, i) => {
      if (i === milieu) m.porte(x, 1.3, 2.35, { couleur: foncer(b.volet, 0.65) });
      else m.fenetre(x, 0.8, 1.15, 1.85, { traverses: 1 });
      for (let e = 1; e < b.niveaux; e++) {
        const y = e * ETAGE + 0.75;
        m.fenetre(x, y, 1.05, 1.85, { volet: b.l / n > 2.7 ? b.volet : null, linteau: e === 1 });
        if (e === 1 && (i === milieu || b.r[1] > 0.6)) balcon(m, x, y - 0.25, 1.7);
      }
    });
  });
  arriere(m, b, () => xs.forEach((x) => { for (let e = 0; e < b.niveaux; e++) m.fenetre(x, e * ETAGE + 0.95, 1, 1.4, { traverses: 1 }); }));
  const mansarde = b.matToit === 'ardoise';
  const faite = m.toit({ y: h, l: b.l, p: b.p, forme: mansarde ? 'mansart' : 'croupe', pente: 0.7, couleur: b.toit });
  if (mansarde) xs.forEach((x) => m.lucarne(x, h + 0.1, b.p / 2 - 0.05, { toit: b.toit, h: 1.15, l: 1.05, fond: 1.1 }));
  for (const s of [-1, 1]) m.cheminee(s * (b.l / 2 - 1.4), -0.6, faite - 2, 2.9, { l: 1.3 });
}

function balcon(m, x, y, l) {
  m.box({ width: l, height: 0.12, depth: 0.75, x, y: y - 0.12, z: 0.38, color: T.pierreOmbre });
  m.plaque(x, y + 0.92, l, 0.06, 0.68, 0.74, T.fer);
  const n = Math.round(l / 0.16);
  for (let k = 0; k <= n; k++) m.aplat(x - l / 2 + (l * k) / n, y, 0.035, 0.92, 0.72, T.fer);
  for (const s of [-1, 1]) m.box({ width: 0.05, height: 0.98, depth: 0.7, x: x + (s * l) / 2, y, z: 0.37, color: T.fer });
}

/** Maison de bourg à rez-de-chaussée commerçant. */
function commerce(devanture) {
  return (m, b) => {
    const d = devanture(b), h = b.niveaux * ETAGE + 0.45;
    m.murs({ l: b.l, p: b.p, h, couleur: b.mur, corniche: T.pierre });
    const n = b.l > 9 ? 3 : 2, xs = travees(b.l, n);
    facade(m, b, () => {
      m.devanture(0, b.l - 0.5, d);
      for (let e = 1; e < b.niveaux; e++) for (const x of xs) m.fenetre(x, e * ETAGE + 0.8, 1.05, 1.75, { volet: b.volet });
      if (d.drapeau) {
        m.box({ width: 0.06, height: 0.06, depth: 0.9, x: b.l / 2 - 0.55, y: 4.3, z: 0.45, color: T.fer });
        m.dans({ x: b.l / 2 - 0.55, y: 3.45, z: 0.62, lacet: Math.PI / 2 }, () => {
          m.box({ width: 0.8, height: 0.8, depth: 0.08, color: d.couleur });
          m.ecrire(d.drapeau, 0, 0.12, 0.6, 0.56, 0.05, d.encre ?? '#f7efdc');
        });
        m.dans({ x: b.l / 2 - 0.55, y: 3.45, z: 0.62, lacet: -Math.PI / 2 }, () => m.ecrire(d.drapeau, 0, 0.12, 0.6, 0.56, 0.05, d.encre ?? '#f7efdc'));
      }
    });
    dos(m, b, 2);
    const faite = m.toit({ y: h, l: b.l, p: b.p, pente: 0.9, couleur: b.toit, mur: b.mur, debord: 0.28, rive: 0.02 });
    m.cheminee(b.l / 2 - 0.55, 0, faite - 1, 2);
    if (d.terrasse) terrasse(m, b, d);
  };
}

/** Tables et parasols devant un café, sur le trottoir ou la place. */
function terrasse(m, b, d) {
  const n = Math.max(2, Math.floor(b.l / 2.6));
  travees(b.l - 0.6, n).forEach((x, i) => {
    if (n > 2 && i === Math.floor(n / 2)) return;
    m.dans({ x, z: b.p / 2 + 1.55 }, () => table(m, i % 2 ? d.store[0] : T.blanc));
  });
}

export function table(m, toile) {
  m.cylinder({ radiusBottom: 0.38, radiusTop: 0.38, height: 0.05, y: 0.72, radial: 10, color: T.blanc });
  m.cylinder({ radiusBottom: 0.04, radiusTop: 0.04, height: 2.35, radial: 5, color: T.fer });
  m.cylinder({ radiusBottom: 1.05, radiusTop: 0.05, height: 0.42, y: 2.1, radial: 8, color: toile });
  for (const [x, z] of [[0.68, 0], [-0.68, 0], [0, 0.62]]) {
    m.box({ width: 0.4, height: 0.05, depth: 0.4, x, y: 0.45, z, color: T.bois });
    m.box({ width: x ? 0.05 : 0.4, height: 0.45, depth: x ? 0.4 : 0.05, x: x * 1.28, y: 0.48, z: z * 1.3, color: T.bois });
    m.box({ width: 0.05, height: 0.45, depth: 0.05, x, z, color: T.fer });
  }
}

function mairie(m, b) {
  const h = 2 * 3.7 + 0.5;
  m.murs({ l: b.l, p: b.p, h, couleur: b.mur, chaines: T.pierre, corniche: T.pierre });
  // Avant-corps central à fronton : la mairie de la IIIe République.
  const lc = 5.4;
  m.murs({ z: b.p / 2 - 0.4, l: lc, p: 1.8, h: h + 0.3, couleur: b.mur, chaines: T.pierre, corniche: T.pierre });
  const xs = travees((b.l - lc) / 2, 2);
  facade(m, b, () => {
    m.plaque(0, 3.75, b.l, 0.2, 0, 0.12, T.pierre);
    for (const s of [-1, 1]) for (const x of xs) for (const y of [0.95, 4.45]) m.fenetre(s * (lc / 2 + (b.l - lc) / 4) + x, y, 1.15, 2.1, { linteau: true });
  });
  m.dans({ z: b.p / 2 + 0.5 }, () => {
    m.porte(0, 1.7, 2.6, { couleur: b.volet, perron: 3 });
    for (const x of [-1.75, 1.75]) m.fenetre(x, 0.95, 0.8, 2.1, {});
    for (const x of [-1.6, 0, 1.6]) m.fenetre(x, 4.45, 1, 2.1, { linteau: true });
    balcon(m, 0, 4.2, 3);
    m.ecrire('MAIRIE', 0, 3.34, 2.6, 0.44, 0.1, '#6a5a3a');
    // Drapeau en berceau sur le balcon.
    m.dans({ x: 0, y: 5.1, z: 0.75 }, () => {
      m.box({ width: 0.05, height: 2.4, depth: 0.05, color: T.blanc, tilt: 0.55 });
      ['#2f4f9b', '#f3efe6', '#c0392f'].forEach((c, k) => m.quad([0.04 + k * 0.42, 1.0, 0.9], [0.46 + k * 0.42, 0.92, 0.9], [0.46 + k * 0.42, 1.92, 1.18], [0.04 + k * 0.42, 2.0, 1.18], srgb(c)));
      ['#2f4f9b', '#f3efe6', '#c0392f'].forEach((c, k) => m.quad([0.46 + k * 0.42, 0.92, 0.89], [0.04 + k * 0.42, 1.0, 0.89], [0.04 + k * 0.42, 2.0, 1.17], [0.46 + k * 0.42, 1.92, 1.17], srgb(c)));
    });
    // Fronton et horloge.
    const y = h + 0.3;
    m.tri([-lc / 2 - 0.2, y, 0.1], [lc / 2 + 0.2, y, 0.1], [0, y + 1.9, 0.1], b.mur);
    horloge(m, 0, y + 0.72, 0.55, 0.12);
  });
  m.toit({ z: b.p / 2 - 0.4, y: h + 0.3, l: lc, p: 1.8 + 5, axe: 'z', pente: 0.66, couleur: b.toit, mur: b.mur, debord: 0.25 });
  const faite = m.toit({ y: h, l: b.l, p: b.p, forme: 'croupe', pente: 0.85, couleur: b.toit });
  // Campanile.
  m.box({ width: 1.7, height: 1.6, depth: 1.7, y: faite - 0.6, color: T.pierre });
  for (const s of [0, 1, 2, 3]) m.dans({ x: Math.sin((s * Math.PI) / 2) * 0.86, y: faite - 0.6, z: Math.cos((s * Math.PI) / 2) * 0.86, lacet: (s * Math.PI) / 2 }, () => m.aplat(0, 0.6, 0.8, 0.85, 0.01, T.noir));
  m.toit({ y: faite + 1, l: 1.7, p: 1.7, forme: 'pavillon', pente: 1.7, couleur: b.toit, debord: 0.2 });
  arriere(m, b, () => { for (const x of travees(b.l, 5)) for (const y of [0.95, 4.45]) m.fenetre(x, y, 1.1, 1.8, {}); });
}

function horloge(m, x, y, r, z) {
  m.dans({ x, y, z }, () => {
    const disque = (rr, zz, c) => { for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, d = ((k + 1) / 16) * Math.PI * 2; m.tri([0, 0, zz], [Math.cos(a) * rr, Math.sin(a) * rr, zz], [Math.cos(d) * rr, Math.sin(d) * rr, zz], c); } };
    disque(r + 0.1, 0.02, T.pierreOmbre);
    m.lum = 0.9;
    disque(r, 0.05, T.blanc);
    m.lum = 0;
    m.aplat(0, 0, 0.07, r * 0.8, 0.07, T.noir);
    m.aplat(r * 0.24, -0.03, r * 0.5, 0.08, 0.075, T.noir);
  });
}

function eglise(m, b) {
  const lt = 5, pt = 5, pn = b.p - pt, hn = 7, ht = 15;
  // Nef en retrait derrière le clocher-porche, bas-côtés, contreforts, abside.
  const zn = -pt / 2;
  m.murs({ z: zn, l: b.l * 0.72, p: pn, h: hn, couleur: b.mur, corniche: T.pierre });
  m.toit({ z: zn, y: hn, l: b.l * 0.72, p: pn, axe: 'z', pente: 1.25, couleur: b.toit, mur: b.mur, debord: 0.3 });
  for (const s of [-1, 1]) {
    const lb = b.l * 0.14;
    m.dans({ x: s * (b.l * 0.36 + lb / 2), z: zn, lacet: (s * Math.PI) / 2 }, () => {
      m.murs({ l: pn - 2, p: lb, h: 3.4, couleur: b.mur });
      m.toit({ y: 3.4, l: pn - 2, p: lb, forme: 'appentis', pente: 0.75, couleur: b.toit, mur: b.mur });
      const n = 5;
      travees(pn - 2, n).forEach((x, i) => {
        m.dans({ z: lb / 2 }, () => ogive(m, x, 1, 0.8, 1.7));
        if (i) m.box({ width: 0.55, height: 3.1, depth: 0.7, x: x - (pn - 2) / n / 2, z: lb / 2 + 0.3, color: T.pierreOmbre });
      });
    });
    m.dans({ x: s * b.l * 0.36, z: zn, lacet: (s * Math.PI) / 2 }, () => travees(pn - 2, 5).forEach((x) => ogive(m, x, 4.6, 0.7, 1.5)));
  }
  m.dans({ z: zn - pn / 2 }, () => {
    const r = b.l * 0.3;
    m.cylinder({ radiusBottom: r, radiusTop: r, height: 5.4 + 3, y: -3, radial: 12, color: b.mur, cap: false });
    m.cylinder({ radiusBottom: r + 0.35, radiusTop: 0, height: 3.4, y: 5.4, radial: 12, color: b.toit });
  });
  // Le clocher, sur la rue : c'est lui qu'on voit de partout.
  m.dans({ z: b.p / 2 - pt / 2 }, () => {
    m.murs({ l: lt, p: pt, h: ht, couleur: b.mur, chaines: T.pierre, corniche: T.pierre });
    m.ceinture(lt, pt, 6.4, 0.25, 0.14, T.pierre);
    m.ceinture(lt, pt, 10.4, 0.25, 0.14, T.pierre);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box({ width: 0.8, height: 9.8, depth: 0.8, x: sx * (lt / 2), z: sz * (pt / 2), color: T.pierreOmbre });
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      m.dans({ x: (Math.sin(a) * lt) / 2, z: (Math.cos(a) * pt) / 2, lacet: a }, () => {
        for (const x of [-0.95, 0.95]) ogive(m, x, 11, 1, 2.7, T.noir, false);
        if (k !== 2) horloge(m, 0, 9.3, 0.7, 0.03);
      });
    }
    m.dans({ z: pt / 2 }, () => {
      ogive(m, 0, 0, 2.5, 3.9, T.pierreOmbre, false);
      m.dans({ z: 0.06 }, () => ogive(m, 0, 0, 1.8, 3.2, srgb('#7a4a35'), false));
      m.box({ width: 3.4, height: 0.16, depth: 1, z: 0.5, y: -0.05, color: T.pierreOmbre });
      ogive(m, 0, 6.9, 0.9, 1.6);
    });
    m.toit({ y: ht, l: lt, p: pt, forme: 'pavillon', pente: 4.1, couleur: b.toit, debord: 0.3 });
    const y = ht + (pt / 2) * 4.1;
    m.box({ width: 0.12, height: 1.7, depth: 0.12, y, color: T.or });
    m.box({ width: 0.85, height: 0.12, depth: 0.12, y: y + 1.05, color: T.or });
  });
}

/** Baie en arc brisé. */
function ogive(m, x, y, l, h, couleur = null, vitre = true) {
  const pts = [];
  const r = l / 2, droit = h - l * 0.8;
  pts.push([-r, 0], [r, 0], [r, droit]);
  for (let k = 1; k < 4; k++) pts.push([r - l * (1 - Math.cos((k / 4) * 1.05)) * 0.98, droit + Math.sin((k / 4) * 1.05) * l * 0.92]);
  pts.push([0, h]);
  for (let k = 3; k > 0; k--) pts.push([-r + l * (1 - Math.cos((k / 4) * 1.05)) * 0.98, droit + Math.sin((k / 4) * 1.05) * l * 0.92]);
  pts.push([-r, droit]);
  m.dans({ x, y, z: 0 }, () => {
    if (vitre) m.face(pts.map(([a, b]) => [a * 1.35, b * 1.08 - 0.08]), T.pierre, { plane: 0.03 });
    m.lum = vitre ? 0.6 : 0;
    m.face(pts, couleur ?? srgb('#4d6478'), { plane: 0.06 });
    m.lum = 0;
  });
}

function ecole(m, b) {
  const h = 4.3;
  m.murs({ l: b.l, p: b.p, h, couleur: b.mur, corniche: T.brique });
  m.ceinture(b.l, b.p, 0.5, 0.5, 0.07, T.brique);
  const n = Math.round(b.l / 2.7), xs = travees(b.l, n), milieu = Math.floor(n / 2);
  facade(m, b, () => {
    xs.forEach((x, i) => {
      if (i === milieu) return;
      m.fenetre(x, 1.1, 1.5, 2.3, { cadre: T.brique, traverses: 2 });
    });
  });
  // Pavillon central d'un étage, avec l'inscription.
  const lc = 6;
  m.murs({ z: 0.6, l: lc, p: b.p, h: 7, couleur: b.mur, chaines: T.brique, corniche: T.brique });
  m.toit({ z: 0.6, y: 7, l: lc, p: b.p, axe: 'z', pente: 0.9, couleur: b.toit, mur: b.mur });
  m.dans({ z: b.p / 2 + 0.6 }, () => {
    m.porte(0, 1.6, 2.4, { couleur: b.volet, cadre: T.brique, perron: 2 });
    for (const x of [-1.9, 1.9]) m.fenetre(x, 1, 1, 1.9, { cadre: T.brique });
    m.plaque(0, 3.55, 4.4, 0.62, 0, 0.08, T.blanc);
    m.ecrire('ÉCOLE', 0, 3.62, 2.3, 0.48, 0.09, '#8c3f30');
    for (const x of [-1.7, 0, 1.7]) m.fenetre(x, 4.6, 1, 1.75, { cadre: T.brique });
    horloge(m, 0, 8.35, 0.5, 0.02);
  });
  for (const s of [-1, 1]) m.toit({ x: s * (lc / 2 + (b.l - lc) / 4), y: h, l: (b.l - lc) / 2, p: b.p, pente: 0.8, couleur: b.toit, mur: b.mur });
  arriere(m, b, () => xs.forEach((x) => m.fenetre(x, 1.1, 1.5, 2.2, { cadre: T.brique })));
}

function chateau(m, b) {
  const h = 9.6, r = 2.9, lx = b.l / 2 - r * 0.6, pz = b.p / 2 - r * 0.6;
  const l = lx * 2, p = pz * 2;
  m.murs({ l, p, h, couleur: b.mur, chaines: null, corniche: T.pierre });
  // Mâchicoulis simplifiés : un rang de corbeaux sous la corniche.
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2, w = k % 2 ? p : l, d = k % 2 ? l : p;
    m.dans({ x: (Math.sin(a) * d) / 2, z: (Math.cos(a) * d) / 2, lacet: a }, () => {
      const n = Math.floor(w / 0.9);
      for (let i = 0; i < n; i++) m.plaque(-w / 2 + (w / n) * (i + 0.5), h - 0.95, 0.35, 0.55, 0, 0.26, T.pierreOmbre);
    });
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    m.tour(sx * lx, sz * pz, r, h + 3 + (sx * sz > 0 ? 1.4 : 0), { mur: b.mur, toit: b.toit });
    for (const y of [2.2, 5.6, 9]) m.dans({ x: sx * lx, z: sz * (pz + r + 0.02), lacet: sz > 0 ? 0 : Math.PI }, () => m.fenetre(0, y, 0.6, 1.3, { traverses: 1 }));
  }
  const xs = travees(l - r * 1.6, 4);
  for (const lacet of [0, Math.PI]) m.dans({ z: lacet ? -pz : pz, lacet }, () => {
    for (const x of xs) for (const y of [1.1, 5.1]) m.fenetre(x, y, 1.2, 2.5, { linteau: true });
    if (!lacet) m.porte(0, 1.7, 2.9, { couleur: b.volet, perron: 3 });
  });
  const faite = m.toit({ y: h, l, p, forme: 'croupe', pente: 1.35, couleur: b.toit });
  for (const x of xs.slice(1, 3)) m.lucarne(x, h - 0.2, pz - 0.2, { toit: b.toit, l: 1.6, h: 2.3, fond: 2.4 });
  // Tourelle d'escalier, hors d'œuvre.
  m.tour(0, -pz - 0.6, 1.7, h + 6, { mur: b.mur, toit: b.toit, cone: 2.2 });
  for (const s of [-1, 1]) m.cheminee(s * l * 0.27, 0, faite - 2.4, 4, { couleur: T.pierreOmbre, l: 1.4 });
}

function atelier(m, b) {
  const h = 4.2;
  m.murs({ l: b.l, p: b.p, h, couleur: b.mur });
  m.ceinture(b.l, b.p, 2.7, 1.52, 0.06, b.volet);
  facade(m, b, () => {
    m.plaque(-b.l * 0.22, 0, 3.8, 3.4, 0, 0.1, T.fer);
    for (let k = 0; k < 7; k++) m.aplat(-b.l * 0.22, 0.05 + k * 0.48, 3.6, 0.42, 0.11, T.zinc);
    m.baie(b.l * 0.27, 0.1, 3.4, 2.4, { vantaux: 3 });
    m.ecrire(b.r[0] > 0.66 ? 'MENUISERIE' : b.r[0] > 0.33 ? 'PLOMBERIE' : 'FERRONNERIE', b.l * 0.2, 3.1, 4.6, 0.75, 0.13, '#f7f2e4', 'sans');
  });
  const n = 2, lp = b.p / n;
  // Sheds : le profil en dents de scie d'une petite zone artisanale.
  for (let k = 0; k < n; k++) m.toit({ z: -b.p / 2 + lp * (k + 0.5), y: h, l: b.l, p: lp, forme: 'appentis', pente: 0.36, couleur: b.toit, mur: T.zinc, debord: 0.05 });
}

function hangar(m, b) {
  const h = 5.4;
  m.murs({ l: b.l, p: b.p, h, couleur: b.mur });
  m.toit({ y: h, l: b.l, p: b.p, axe: 'z', pente: 0.32, couleur: b.toit, mur: b.mur, debord: 0.2, rive: 0.5 });
  facade(m, b, () => {
    for (const x of [-b.l * 0.24, b.l * 0.24]) {
      m.plaque(x, 0, 4.6, 4.4, 0, 0.1, b.volet);
      for (let k = 1; k < 9; k++) m.aplat(x, k * 0.49, 4.5, 0.05, 0.11, foncer(b.volet, 0.7));
    }
  });
  for (const s of [-1, 1]) m.dans({ x: (s * b.l) / 2, lacet: (s * Math.PI) / 2 }, () => m.baie(0, 3.6, b.p * 0.7, 1, { vantaux: 8 }));
}

function garage(m, b) {
  const h = 4;
  m.murs({ l: b.l, p: b.p, h, couleur: b.mur });
  m.toit({ y: h, l: b.l, p: b.p, forme: 'plat', couleur: b.volet });
  facade(m, b, () => {
    m.plaque(0, 3.05, b.l + 0.1, 1.35, 0, 0.3, b.volet);
    m.ecrire('GARAGE DU PONT', 0, 3.32, Math.min(b.l - 1.5, 9), 0.8, 0.31, '#fbf6e8', 'sans');
    m.baie(-b.l * 0.24, 0.1, b.l * 0.42, 2.75, { vantaux: 4 });
    for (const x of [b.l * 0.13, b.l * 0.36]) {
      m.plaque(x, 0, 3.1, 2.85, 0, 0.08, T.blanc);
      for (let k = 1; k < 6; k++) m.aplat(x, k * 0.47, 3, 0.04, 0.09, T.pierreOmbre);
    }
  });
  arriere(m, b, () => { for (const x of travees(b.l, 4)) m.fenetre(x, 1.6, 1.6, 0.9, { cadre: null, traverses: 0 }); });
}

const STONE = { murs: [0, 1, 0, 3], volets: [0, 1, 3, 5, 6] };
const V = (v) => srgb(v);

export const CATALOGUE = {
  ville: { nom: 'Maison de ville', groupe: 'Maisons', l: [6, 7.6, 9.5], p: 9, niveaux: [1, 2, 3], retrait: 0, cote: 0, fond: 10, parcelle: 'jardin', cloture: 'muret', ...STONE, toits: [0, 0, 1, 2], batir: maisonDeVille },
  mitoyenne: { nom: 'Maison mitoyenne', groupe: 'Maisons', l: [4.8, 5.8, 7], p: 8, niveaux: [1, 2, 3], retrait: 0, cote: 0, fond: 10, parcelle: 'jardin', cloture: 'muret', murs: [3, 4, 5, 2, 0], volets: [0, 1, 2, 4, 5, 6], toits: [2, 3, 4, 1], batir: maisonMitoyenne },
  longere: { nom: 'Longère', groupe: 'Maisons', l: [13, 14.5, 17], p: 6.5, niveaux: [1, 1, 1], retrait: 4, cote: 1.8, fond: 14, parcelle: 'cour', cloture: 'muret', murs: [1, 0, 2], volets: [0, 1, 2, 6], toits: [2, 3, 1], batir: longere },
  pavillon: { nom: 'Pavillon', groupe: 'Maisons', l: [11, 12.5, 14], p: 8.2, niveaux: [1, 1, 2], retrait: 5.5, cote: 2.2, fond: 13, parcelle: 'jardin', cloture: 'haie', murs: [3, 1, 4, 3], volets: [3, 0, 1, 2], toits: [2, 4, 3, 1], batir: pavillon },
  contemporaine: { nom: 'Contemporaine', groupe: 'Maisons', l: [10, 11.5, 13], p: 8.5, niveaux: [1, 1, 1], retrait: 5.5, cote: 2.4, fond: 13, parcelle: 'jardin', cloture: 'haie', murs: [3, 6, 0], volets: [7, 5, 2], toits: [1], batir: maisonContemporaine },
  immeuble: { nom: 'Petit immeuble', groupe: 'Maisons', l: [11, 14, 18], p: 10.5, niveaux: [2, 3, 4], retrait: 0, cote: 0, fond: 8, parcelle: 'cour', cloture: 'muret', ...STONE, toits: [0, 1, 0, 2], batir: immeuble },
  boulangerie: { nom: 'Boulangerie', groupe: 'Commerces', l: [6.5, 7.8, 9], p: 9, niveaux: [1, 2, 3], retrait: 0, cote: 0, fond: 7, parcelle: 'cour', cloture: 'muret', murs: [1, 0], volets: [4, 2], toits: [2, 0], batir: commerce(() => ({ couleur: V('#8a4f2c'), texte: 'BOULANGERIE', store: [V('#c9892f')], drapeau: 'PAIN' })) },
  cafe: { nom: 'Café-restaurant', groupe: 'Commerces', l: [8, 10, 12], p: 9.5, niveaux: [1, 2, 3], retrait: 0, cote: 0, fond: 7, parcelle: 'cour', cloture: 'muret', murs: [0, 3, 5], volets: [2, 1], toits: [0, 2], batir: commerce(() => ({ couleur: V('#8e2f2a'), texte: 'CAFÉ DE LA PLACE', store: [V('#a8352d')], terrasse: true })) },
  epicerie: { nom: 'Épicerie', groupe: 'Commerces', l: [6.5, 7.8, 9], p: 9, niveaux: [1, 2, 3], retrait: 0, cote: 0, fond: 7, parcelle: 'cour', cloture: 'muret', murs: [3, 1, 4], volets: [1, 6], toits: [2, 1], batir: commerce(() => ({ couleur: V('#3f6b4a'), texte: 'ÉPICERIE', store: [V('#4d7f58')], porte: 0.25 })) },
  pharmacie: { nom: 'Pharmacie', groupe: 'Commerces', l: [6.5, 7.8, 9], p: 9, niveaux: [1, 2, 3], retrait: 0, cote: 0, fond: 7, parcelle: 'cour', cloture: 'muret', murs: [0, 3], volets: [3, 6], toits: [0, 1], batir: commerce(() => ({ couleur: V('#dfe3da'), texte: 'PHARMACIE', encre: '#2f8a4a', drapeau: '✚', porte: 0.75 })) },
  mairie: { nom: 'Mairie', groupe: 'Public', l: [16, 17, 20], p: 10, niveaux: [2, 2, 2], retrait: 5, cote: 2, fond: 5, parcelle: 'parvis', cloture: null, murs: [0], volets: [5, 1], toits: [0, 1], batir: mairie },
  eglise: { nom: 'Église', groupe: 'Public', l: [11, 12, 14], p: 27, niveaux: [1, 1, 1], retrait: 5, cote: 2.5, fond: 5, parcelle: 'parvis', cloture: null, murs: [0, 1], volets: [2], toits: [0, 1], batir: eglise },
  ecole: { nom: 'École', groupe: 'Public', l: [20, 23, 28], p: 8, niveaux: [1, 1, 1], retrait: 5, cote: 2, fond: 16, parcelle: 'recreation', cloture: 'grille', murs: [0, 1], volets: [1, 0], toits: [2, 0], batir: ecole },
  chateau: { nom: 'Château', groupe: 'Public', l: [24, 26, 30], p: 17, niveaux: [2, 2, 2], retrait: 8, cote: 4, fond: 12, parcelle: 'parc', cloture: 'haie', murs: [0], volets: [2], toits: [0], batir: chateau },
  atelier: { nom: 'Atelier', groupe: 'Activité', l: [12, 15, 19], p: 12, niveaux: [1, 1, 1], retrait: 7, cote: 2, fond: 5, parcelle: 'parking', cloture: 'grille', murs: [6, 3], volets: [5, 1, 2], toits: [1], batir: atelier },
  hangar: { nom: 'Hangar', groupe: 'Activité', l: [14, 18, 24], p: 14, niveaux: [1, 1, 1], retrait: 7, cote: 2.5, fond: 5, parcelle: 'parking', cloture: null, murs: [6, 7], volets: [5, 0], toits: [1], batir: hangar },
  garage: { nom: 'Garage auto', groupe: 'Activité', l: [14, 17, 20], p: 11, niveaux: [1, 1, 1], retrait: 8, cote: 1.5, fond: 4, parcelle: 'parking', cloture: null, murs: [3, 6], volets: [2, 5, 0], toits: [1], batir: garage },
};
export const GROUPES = ['Maisons', 'Commerces', 'Public', 'Activité'];
