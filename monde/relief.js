/*
 * relief — la forme du terrain vierge, calculée d'une graine. Module pur.
 *
 * Une vallée habitable plutôt qu'une montagne : une rivière au niveau zéro, une
 * berge basse et plate où l'on bâtit facilement, un coteau en face pour le
 * château. Les pentes restent sous 15 %, la limite où une rue tient sans mur.
 */
import { bruit, marche } from './bruit.js';

/** Côté du territoire, en mètres. */
export const TAILLE = 420;
/** Pas de la maille du terrain, en mètres. */
export const PAS = 2;
/** Demi-largeur du lit de la rivière, en mètres. */
const LIT = 9;

/** Position de la rivière (z) à l'abscisse `x`. */
export function axeRiviere(x, graine) {
  const p = (graine % 97) * 0.31;
  return 62 + 24 * Math.sin(x / 78 + p) + 7 * Math.sin(x / 31 + p * 2.3);
}

/** Altitude naturelle au point, en mètres. L'eau est à zéro. */
export function altitude(x, z, { graine = 1, riviere = true } = {}) {
  const collines = bruit(x / 125 + 31, z / 125 + 17, graine) * 0.72 + bruit(x / 48, z / 48, graine + 5) * 0.28;
  if (!riviere) return 2 + collines * 11;

  const zr = axeRiviere(x, graine);
  const pente = (axeRiviere(x + 1, graine) - axeRiviere(x - 1, graine)) / 2;
  const ecart = (z - zr) / Math.hypot(1, pente);
  const d = Math.abs(ecart);
  // Rive nord (z décroissant) : le coteau ; rive sud : la plaine.
  const vallee = ecart < 0 ? marche(22, 170, d) * 13 : marche(24, 120, d) * 5;
  const sol = 1.7 + vallee * (0.35 + collines) + marche(14, 60, d) * collines * 2.2;
  return -2.3 + (sol + 2.3) * marche(LIT - 1.5, LIT + 5, d);
}
