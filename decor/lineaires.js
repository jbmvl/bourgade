/*
 * lineaires — haies et murets de WorldPaint, posés le long d'un
 * tracé du jeu. Sections, couleurs et formes viennent du catalogue du moteur ;
 * ce module ne fait que brancher ses fonctions, comme `furnitureLayer` là-bas.
 */
import { defaultTheme } from '../moteur/themes/default.js';
import { furnitureSpecsFor } from '../moteur/layers/furnitureKit.js';
import { appendFoliageRow, foliageView, hedgeStyleFor } from '../moteur/layers/hedgeGeometry.js';
import { appendProfile, createProfileBuffer, resamplePath } from '../moteur/layers/ribbonGeometry.js';
import { coloredProfileGeometrySteps } from '../moteur/layers/profileGeometry.js';
import { facetJitter } from '../moteur/layers/facetJitter.js';
import { finishGeneration } from '../moteur/core/generationSteps.js';

const { furniture } = defaultTheme;
const SPECS = furnitureSpecsFor(furniture.colors);
/** Enfoncement au pied : une pente n'ouvre pas de jour. */
const PIED_M = 0.12;
const PAS_MURET_M = 1.2;
const SEL_MURET = 811;

/** Haie, dont `foliage` ajuste la taille. */
export function haie(tampon, frame, path, sol, foliage = {}) {
  const style = hedgeStyleFor('hedge');
  appendFoliageRow(tampon, {
    frame, path, salt: style.salt, foliage: { ...style.foliage, ...foliage }, profile: SPECS.profiles.hedge, sampleElevation: sol, lift: -PIED_M,
    tints: furniture.hedgeTints,
  });
}

/** Muret de pierre sèche, versé facette par facette ; `hausse` : part de la hauteur du moteur (0,92 m). */
export function muret(verser, frame, [a, b], sol, hausse = 1) {
  const path = resamplePath([a, b], PAS_MURET_M), fin = path[path.length - 1];
  if (!fin) return;
  const reste = Math.hypot(b.x - fin.x, b.z - fin.z);
  if (reste > PAS_MURET_M * 0.25 || path.length < 2) path.push({ x: b.x, z: b.z, distance: fin.distance + reste });
  else Object.assign(fin, { x: b.x, z: b.z });
  const grain = facetJitter(frame, path, SEL_MURET, SPECS.dryStoneWallGrain), t = createProfileBuffer();
  appendProfile(t, {
    path, profile: SPECS.profiles.dryStoneWall, sampleElevation: sol, lift: -PIED_M, closed: true, smoothRadius: 1,
    scaleUp: grain.up.map((v) => v * hausse), scaleAcross: grain.across, lateralJitter: grain.lateral,
  });
  const lire = (source, i) => [source[i * 3], source[i * 3 + 1], source[i * 3 + 2]];
  for (let i = 0; i < t.indices.length; i += 3) {
    const [p, q, r] = [0, 1, 2].map((k) => t.indices[i + k]);
    const teintes = [p, q, r].map((k) => lire(t.colors, k));
    verser(lire(t.positions, p), lire(t.positions, q), lire(t.positions, r), [0, 1, 2].map((c) => (teintes[0][c] + teintes[1][c] + teintes[2][c]) / 3));
  }
}

/** Géométrie d'un tampon de feuillage, à dessiner avec `createFurnitureMaterial(THREE, { foliage: true })`. */
export const geometrieFeuillage = (THREE, tampon) => finishGeneration(coloredProfileGeometrySteps(THREE, foliageView(tampon), { flat: true }));
