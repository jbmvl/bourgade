/*
 * modeles — les petites pièces : essences d'arbres et mobilier. L'essentiel
 * vient des catalogues de WorldPaint ; ne sont dessinées ici que les pièces
 * qu'il n'a pas (voiture, puits, parasol).
 */
import { defaultTheme } from '../moteur/themes/default.js';
import { treePrototype } from '../moteur/models/treeKit.js';
import { FURNITURE_BUILDERS } from '../moteur/layers/furnitureKit.js';
import { Macon, T } from '../bati/macon.js';
import { table } from '../bati/catalogue.js';
import { srgb } from '../moteur/core/color.js';

const V = defaultTheme.trees.variants;
const fleuri = (v, r, g, b) => ({ ...v, hue: { r, g, b }, fruit: undefined });

/** `h` : hauteurs [min, max] ; `r` : place prise au sol, pour espacer le pinceau. */
export const ESSENCES = {
  tilleul: { nom: 'Tilleul', h: [6.5, 8.5], r: 3.2, variante: V[34] },
  chene: { nom: 'Chêne', h: [8, 11], r: 4, variante: V[0] },
  bouleau: { nom: 'Bouleau', h: [7, 9.5], r: 2.6, variante: V[21] },
  peuplier: { nom: 'Peuplier', h: [12, 16], r: 2.6, variante: V[4] },
  cerisier: { nom: 'Cerisier', h: [4, 5.2], r: 2.6, variante: fleuri(V[33], 2.6, 1.15, 2.7) },
  pommier: { nom: 'Pommier', h: [3.6, 4.6], r: 2.6, variante: V[16] },
  saule: { nom: 'Saule', h: [6, 8], r: 3.6, variante: V[25] },
  cedre: { nom: 'Pin', h: [9, 12], r: 3.2, variante: V[28] },
  sapin: { nom: 'Sapin', h: [7, 11], r: 2.4, variante: V[5] },
  buisson: { nom: 'Buisson', h: [1, 1.7], r: 1.2, variante: V[10] },
};

export const prototypeArbre = (essence, i) => treePrototype(ESSENCES[essence].variante, i);

const F = defaultTheme.furniture.colors;
const moteur = (nom) => () => FURNITURE_BUILDERS[nom](F, defaultTheme.furniture);

function voiture() {
  const m = new Macon(), c = [1, 1, 1], v = srgb('#39444d');
  m.box({ width: 1.72, height: 0.55, depth: 4.05, y: 0.32, color: c });
  m.box({ width: 1.66, height: 0.14, depth: 3.7, y: 0.86, color: c });
  // Habitacle : vitrage sombre, pavillon de la couleur de la caisse.
  m.taper({ width: 1.56, depth: 2.35, widthTop: 1.28, depthTop: 1.5, height: 0.5, y: 0.98, z: -0.25, color: v });
  m.box({ width: 1.3, height: 0.07, depth: 1.52, y: 1.46, z: -0.25, color: c });
  for (const x of [-0.8, 0.8]) for (const z of [-1.25, 1.25]) {
    m.cylinder({ radiusBottom: 0.33, radiusTop: 0.33, height: 0.2, radial: 10, x: x + 0.1, y: 0.33, z, roll: Math.PI / 2, color: T.noir });
  }
  for (const x of [-0.6, 0.6]) {
    m.box({ width: 0.34, height: 0.15, depth: 0.06, x, y: 0.62, z: 2.02, color: srgb('#fff6dc') });
    m.box({ width: 0.34, height: 0.15, depth: 0.06, x, y: 0.62, z: -2.02, color: srgb('#b3271f') });
  }
  m.box({ width: 1.74, height: 0.12, depth: 4.12, y: 0.3, color: srgb('#4a4d50') });
  // Ombre de contact, pour les voitures qui roulent sans ombre portée.
  m.box({ width: 1.95, height: 0.02, depth: 4.2, y: 0.03, color: srgb('#4a494c') });
  return m;
}

function puits() {
  const m = new Macon();
  m.cylinder({ radiusBottom: 0.95, radiusTop: 0.9, height: 0.95, radial: 12, color: T.pierreOmbre });
  m.cylinder({ radiusBottom: 0.7, radiusTop: 0.7, height: 0.02, radial: 12, y: 0.95, color: T.noir });
  for (const x of [-0.8, 0.8]) m.box({ width: 0.12, height: 2.1, depth: 0.12, x, color: T.bois });
  m.box({ width: 1.7, height: 0.12, depth: 0.12, y: 1.75, color: T.bois });
  m.toit({ y: 2.05, l: 1.9, p: 1.5, pente: 0.8, couleur: T.tuile, mur: T.bois, debord: 0.15 });
  return m;
}

function terrasse() {
  const m = new Macon();
  table(m, srgb('#c8553d'));
  return m;
}

/**
 * Mobilier que le joueur pose. `aligne` : la pièce se règle sur la rue voisine,
 * à `rive` mètres du bord de chaussée ; `r` : rayon d'encombrement.
 */
export const OBJETS = {
  lampadaire: { nom: 'Lampadaire', r: 0.6, aligne: true, rive: 0.75, lampe: true, modele: moteur('streetLampClassic') },
  voiture: { nom: 'Voiture', r: 2.2, aligne: true, rive: 0.5, modele: voiture, teintes: ['#c9483a', '#e9e6df', '#4a6c8c', '#d8a53c', '#5d7a68', '#8d9196', '#7fa7b8', '#3f444b'] },
  banc: { nom: 'Banc', r: 1, aligne: true, rive: 1.5, modele: moteur('bench') },
  jardiniere: { nom: 'Jardinière', r: 1, aligne: true, rive: 1.2, modele: moteur('flowerPlanter') },
  terrasse: { nom: 'Parasol', r: 1.3, aligne: true, rive: 1.4, modele: terrasse },
  fontaine: { nom: 'Fontaine', r: 1.6, modele: moteur('fountain') },
  marche: { nom: 'Étal', r: 2.2, aligne: true, rive: 2.6, modele: moteur('marketChalet') },
  abribus: { nom: 'Abribus', r: 1.9, aligne: true, rive: 1.5, modele: moteur('busShelter') },
  monument: { nom: 'Monument', r: 1.8, modele: moteur('monument') },
  croix: { nom: 'Calvaire', r: 0.6, modele: moteur('cemeteryCross') },
  puits: { nom: 'Puits', r: 1.2, modele: puits },
  lavoir: { nom: 'Lavoir', r: 3.2, modele: moteur('lavoir') },
  paille: { nom: 'Botte de paille', r: 1.1, modele: moteur('hayBaleRound') },
  moulin: { nom: 'Moulin', r: 3.4, modele: moteur('windmill') },
  chateaudeau: { nom: "Château d'eau", r: 4.8, modele: moteur('waterTower') },
};
