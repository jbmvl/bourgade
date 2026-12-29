/*
 * ville — les données d'une ville, leur histoire et leur sauvegarde. Module
 * pur : le coffre reçoit son stockage, ce qui le rend testable sous Node.
 *
 * On n'enregistre que ce que le joueur a fait. Parcelles, jardins, trottoirs,
 * passants et fenêtres allumées se recalculent des mêmes graines.
 */
import { altitude, axeRiviere, LIEUX, TAILLE } from '../monde/relief.js';
import { bruit } from '../monde/bruit.js';
import { randomStream as suite } from '../moteur/core/groundSeed.js';

export const FORMAT = 1;
const SECTIONS = ['routes', 'batiments', 'arbres', 'objets', 'sols'];
const arrondi = (v) => Math.round(v * 100) / 100;

/** Végétation d'origine : ripisylve et bosquets, jamais au milieu de la vallée constructible. */
export function semerNature(carte) {
  const r = suite(carte.graine * 31 + 7), arbres = [], demi = TAILLE / 2 - 5;
  const planter = (k, x, z, h) => {
    if (Math.abs(x) > demi || Math.abs(z) > demi || altitude(x, z, carte) < 0.9) return;
    if (arbres.some((a) => (a.x - x) ** 2 + (a.z - z) ** 2 < 14)) return;
    arbres.push({ k, x: arrondi(x), z: arrondi(z), h: arrondi(h), r: arrondi(r() * 6.28) });
  };
  if (carte.riviere !== false) {
    for (let x = -demi; x < demi; x += 5 + r() * 13) {
      const cote = r() > 0.45 ? 1 : -1, z = axeRiviere(x, carte.graine) + cote * (15 + r() * 6);
      const peuplier = bruit(x / 60, 3, carte.graine) > 0.55;
      planter(peuplier ? 'peuplier' : r() > 0.5 ? 'saule' : 'buisson', x, z, peuplier ? 12 + r() * 4 : 5 + r() * 2.5);
      if (arbres.length && arbres[arbres.length - 1].k === 'buisson') arbres[arbres.length - 1].h = arrondi(1 + r() * 0.6);
    }
  }
  for (let n = 0; n < 1500; n++) {
    const x = (r() * 2 - 1) * demi, z = (r() * 2 - 1) * demi;
    const bord = Math.max(Math.abs(x), Math.abs(z)) / demi;
    if (bruit(x / 42, z / 42, carte.graine + 21) + (bord - 0.75) * 0.75 < 0.76) continue;
    const v = r();
    planter(v < 0.5 ? 'chene' : v < 0.7 ? 'tilleul' : v < 0.85 ? 'bouleau' : 'buisson', x, z, v < 0.5 ? 8 + r() * 3 : v < 0.85 ? 7 + r() * 2 : 1.2 + r() * 0.5);
  }
  return arbres;
}

export function villeVierge({ graine = 3, riviere = true, nom = 'Ma ville' } = {}) {
  const carte = { graine, riviere };
  return { format: FORMAT, nom, carte, heure: 'midi', suivant: 1, routes: [], batiments: [], arbres: semerNature(carte), objets: [], sols: [] };
}

/** Relit une ville enregistrée ou importée ; lève une erreur lisible si ce n'en est pas une. */
export function lireVille(texte) {
  let v;
  try { v = typeof texte === 'string' ? JSON.parse(texte) : texte; } catch { throw new Error("Ce fichier n'est pas une ville."); }
  if (!v || typeof v !== 'object' || !v.carte || !Number.isFinite(v.carte.graine)) throw new Error("Ce fichier n'est pas une ville.");
  if (v.format > FORMAT) throw new Error('Cette ville vient d’une version plus récente du jeu.');
  const nombre = (...n) => n.every(Number.isFinite);
  const pts = (p) => Array.isArray(p) && p.length > 1 && p.every((q) => Array.isArray(q) && nombre(q[0], q[1]));
  const liste = (s, bon) => (Array.isArray(v[s]) ? v[s].filter((e) => e && typeof e === 'object' && bon(e)) : []);
  return {
    format: FORMAT, nom: String(v.nom ?? 'Ma ville').slice(0, 60), heure: String(v.heure ?? 'midi'), vue: v.vue,
    carte: { graine: v.carte.graine, riviere: v.carte.riviere !== false, ...(v.carte.lieu in LIEUX && { lieu: v.carte.lieu }) },
    suivant: Math.max(1, Number(v.suivant) || 1, ...[...(v.routes ?? []), ...(v.batiments ?? [])].map((e) => (Number(e?.id) || 0) + 1)),
    routes: liste('routes', (e) => pts(e.pts)),
    batiments: liste('batiments', (e) => nombre(e.x, e.z, e.rot, e.l, e.p, e.niveaux)),
    arbres: liste('arbres', (e) => nombre(e.x, e.z, e.h, e.r)),
    objets: liste('objets', (e) => nombre(e.x, e.z, e.rot)),
    sols: liste('sols', (e) => pts(e.pts)),
  };
}

/** Annuler et rétablir, par instantanés : la ville entière tient en quelques dizaines de Ko. */
export class Histoire {
  constructor(limite = 80) { this.limite = limite; this.repartir(null); }
  _photo(ville) { return JSON.stringify({ suivant: ville.suivant, ...Object.fromEntries(SECTIONS.map((s) => [s, ville[s]])) }); }
  repartir(ville) { this.passe = ville ? [this._photo(ville)] : []; this.futur = []; }
  /** À appeler après chaque geste ; un geste sans effet ne laisse pas de trace. */
  noter(ville) {
    const p = this._photo(ville);
    if (p === this.passe[this.passe.length - 1]) return false;
    this.passe.push(p);
    if (this.passe.length > this.limite) this.passe.shift();
    this.futur = [];
    return true;
  }
  get peutAnnuler() { return this.passe.length > 1; }
  get peutRetablir() { return this.futur.length > 0; }
  annuler(ville) {
    if (!this.peutAnnuler) return false;
    this.futur.push(this.passe.pop());
    Object.assign(ville, JSON.parse(this.passe[this.passe.length - 1]));
    return true;
  }
  retablir(ville) {
    if (!this.peutRetablir) return false;
    this.passe.push(this.futur.pop());
    Object.assign(ville, JSON.parse(this.passe[this.passe.length - 1]));
    return true;
  }
}

const INDEX = 'bourgade.villes', COURANTE = 'bourgade.courante', cleDe = (id) => `bourgade.ville.${id}`;

/** Les villes rangées sur l'appareil. */
export class Coffre {
  constructor(stockage) { this.stockage = stockage; }
  liste() { try { return JSON.parse(this.stockage.getItem(INDEX)) ?? []; } catch { return []; } }
  courante() { return this.stockage.getItem(COURANTE); }
  nouvelId() { let n = Date.now(); const pris = new Set(this.liste().map((v) => v.id)); while (pris.has(n.toString(36))) n++; return n.toString(36); }

  /** @returns {boolean} faux si l'appareil refuse d'enregistrer (navigation privée, mémoire pleine). */
  sauver(id, ville, date = Date.now()) {
    try {
      this.stockage.setItem(cleDe(id), JSON.stringify(ville));
      this.stockage.setItem(INDEX, JSON.stringify([{ id, nom: ville.nom, date, batiments: ville.batiments.length }, ...this.liste().filter((v) => v.id !== id)]));
      this.stockage.setItem(COURANTE, id);
      return true;
    } catch { return false; }
  }
  ouvrir(id) { const t = this.stockage.getItem(cleDe(id)); return t ? lireVille(t) : null; }
  oublier(id) {
    this.stockage.removeItem(cleDe(id));
    this.stockage.setItem(INDEX, JSON.stringify(this.liste().filter((v) => v.id !== id)));
  }
}
