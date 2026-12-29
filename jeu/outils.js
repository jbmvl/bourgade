/*
 * outils — ce que fait le doigt. Chaque outil reçoit `debut`, `glisse`, `fin`,
 * `annule` et `survol`, avec le point visé `{sol, ecran, origine, direction}`,
 * et ne modifie la ville qu'à travers `jeu`.
 */
import { mettreAuPropre, longueur } from '../monde/trace.js';
import { VOIES, RAYON_GIRATOIRE } from '../monde/voirie.js';
import { CATALOGUE } from '../bati/catalogue.js';
import { implanter, nouveau, versMonde } from '../bati/implantation.js';
import { ESSENCES, OBJETS } from '../decor/modeles.js';
import { ajouterRoute, ajouterSol, centreGiratoire, degagerBatiment, gommer, gommerSol, placeLibre, poserGiratoire, rangerObjet, solDepuisTrace } from './regles.js';
import { SOLS } from '../monde/solPeint.js';

const arrondi = (v) => Math.round(v * 100) / 100;
const demi = (type) => VOIES[type].demi;
const ecart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const COUL_RUE = { rue: '#77767a', depart: '#77767a', ruelle: '#b3a48c', chemin: '#b59f78', giratoire: '#77767a' };
export const coinsDe = (r) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const q = versMonde(r, (i * r.l) / 2, (j * r.p) / 2); return [q.x, q.z]; });

/** Regarder : un doigt déplace la vue, touche pour choisir, glisse ce qui est choisi. */
export class Main {
  constructor(jeu) { this.jeu = jeu; }
  debut(p) {
    const { jeu } = this;
    this.depart = p; this.avant = p.ecran; this.bouge = false; this.prise = null;
    const vise = jeu.designer(p);
    if (vise && jeu.estChoisi(vise)) this.prise = vise;
    else if (vise) this.appui = setTimeout(() => { if (!this.bouge) { jeu.choisir(vise); this.prise = vise; navigator.vibrate?.(8); } }, 380);
  }
  glisse(p) {
    const { jeu } = this;
    if (!this.bouge && Math.hypot(p.ecran.x - this.depart.ecran.x, p.ecran.y - this.depart.ecran.y) < 7) return;
    clearTimeout(this.appui);
    if (!this.bouge) { this.bouge = true; if (this.prise) jeu.saisir(this.prise, this.depart); }
    if (this.prise) jeu.deplacer(p);
    else jeu.camera.glisser(this.avant.x, this.avant.y, p.ecran.x, p.ecran.y);
    this.avant = p.ecran;
  }
  fin(p) {
    clearTimeout(this.appui);
    if (this.prise && this.bouge) this.jeu.lacher();
    else if (!this.bouge) { const v = this.jeu.designer(p); if (v || !this.prise) this.jeu.choisir(v); }
    this.prise = null;
  }
  annule() { clearTimeout(this.appui); if (this.prise && this.bouge) this.jeu.lacher(); this.prise = null; }
}

/** Tracer : la rue se dessine comme au crayon, un rond-point se pose. */
export class Tracer {
  constructor(jeu) { this.jeu = jeu; this.type = 'rue'; }
  _apercu() {
    const { jeu, type } = this;
    this.pts = mettreAuPropre(this.brut, jeu.ville.routes, demi);
    const pts = this.pts ?? this.brut;
    jeu.reperes.trait('bord', pts, { largeur: (demi(type) + 0.45) * 2, couleur: '#fffaf0', opacite: 0.95 });
    jeu.reperes.trait('rue', pts, { largeur: demi(type) * 2, couleur: COUL_RUE[type], opacite: this.pts ? 0.9 : 0.45 });
  }
  _rond(p) {
    this.centre = centreGiratoire(this.jeu.ville, p.sol.x, p.sol.z);
    this.jeu.reperes.cercle('bord', this.centre.x, this.centre.z, RAYON_GIRATOIRE, { largeur: 6.1, couleur: '#fffaf0' });
    this.jeu.reperes.cercle('rue', this.centre.x, this.centre.z, RAYON_GIRATOIRE, { largeur: 5.2, couleur: '#77767a' });
  }
  debut(p) {
    this.jeu.choisir(null);
    if (!p.sol) { this.brut = null; return; }
    if (this.type === 'giratoire') { this._rond(p); return; }
    this.brut = [[p.sol.x, p.sol.z]];
  }
  glisse(p, dernier = true) {
    if (!p.sol) return;
    if (this.type === 'giratoire') { if (dernier) this._rond(p); return; }
    if (!this.brut) return;
    const d = this.brut[this.brut.length - 1];
    if (Math.hypot(d[0] - p.sol.x, d[1] - p.sol.z) > 0.8) this.brut.push([p.sol.x, p.sol.z]);
    if (dernier && this.brut.length > 1) this._apercu();
  }
  fin() {
    const { jeu } = this;
    jeu.reperes.effacer('bord', 'rue');
    let retires = 0;
    if (this.type === 'giratoire') {
      if (!this.centre || !jeu.monde.terrain.dedans(this.centre.x, this.centre.z, 16) || jeu.monde.terrain.eauEn(this.centre.x, this.centre.z, 0.6)) { jeu.dire('Pas la place pour un rond-point ici.'); return; }
      retires = poserGiratoire(jeu.ville, this.centre.x, this.centre.z);
    } else {
      if (!this.brut) return;
      if (!this.pts) { if (longueur(this.brut) > 3) jeu.dire('Un trait un peu plus long, et la rue apparaît.'); return; }
      retires = ajouterRoute(jeu.ville, this.pts, this.type);
    }
    this.brut = this.pts = this.centre = null;
    jeu.valider('route');
    if (retires) jeu.dire(retires > 1 ? `${retires} bâtiments ont laissé place à la rue.` : 'Un bâtiment a laissé place à la rue.', true);
  }
  annule() { this.brut = this.pts = this.centre = null; this.jeu.reperes.effacer('bord', 'rue'); }
}

/** Bâtir : toucher pour poser ; glisser le long d'une rue aligne une rangée de maisons. */
export class Batir {
  constructor(jeu) { this.jeu = jeu; this.type = 'ville'; this._neuf(); }
  _neuf() { this.modele = { ...nouveau(this.type, this.jeu.graine()), id: 'fantome' }; }
  regler(type) { this.type = type; this._neuf(); this.jeu.fantome(null); }
  get enSerie() { return CATALOGUE[this.type].groupe === 'Maisons'; }
  _viser(p, options) {
    if (!p?.sol) { this.jeu.fantome(null); this.place = null; return; }
    if (this.jeu.ville.routes.length === 0) this.modele.rot = this.jeu.versCamera();
    this.place = implanter(this.modele, p.sol.x, p.sol.z, this.jeu.monde.lieu, this.jeu.ville.batiments, options);
    this.jeu.fantome(this.place.b, this.place.ok);
  }
  _poser() {
    if (!this.place?.ok) return false;
    const { jeu } = this, b = { ...this.place.b, id: jeu.ville.suivant++ };
    for (const c of ['x', 'z', 'l']) b[c] = arrondi(b[c]);
    b.rot = Math.round(b.rot * 1e4) / 1e4;
    degagerBatiment(jeu.ville, b);
    jeu.ville.batiments.push(b);
    this.dernier = b;
    this._neuf();
    jeu.fantome(null);
    jeu.appliquer();
    navigator.vibrate?.(6);
    return true;
  }
  survol(p) { this._viser(p); }
  debut(p) { this.jeu.choisir(null); this.depart = p; this.bouge = false; this.poses = 0; this.touche = this.jeu.designer(p, 'batiment'); this._viser(p); }
  glisse(p, dernier = true) {
    if (!dernier) return;
    if (!this.bouge && Math.hypot(p.ecran.x - this.depart.ecran.x, p.ecran.y - this.depart.ecran.y) < 12) return;
    this.bouge = true;
    if (this.enSerie && p.sol && this.depart.sol && this.jeu.monde.voirie.rive(this.depart.sol.x, this.depart.sol.z, 30)) {
      // Chaque fois que le doigt a parcouru une façade, une maison se pose.
      if (!this.poses) {
        if (ecart(p.sol, this.depart.sol) < this.modele.l * 0.6) return;
        this._viser(this.depart, { retrecir: false });
        if (this._poser()) this.poses++;
      }
      this._viser(p, { retrecir: false });
      if (this.dernier && this.place?.ok && ecart(this.place.b, this.dernier) < (this.dernier.l + this.place.b.l) / 2 + 2 * CATALOGUE[this.type].cote + 6
        && ecart(p.sol, this.place.b) < this.place.b.p / 2 + 9 && ecart(p.sol, this.dernier) > this.dernier.l * 0.6 && this._poser()) this.poses++;
      return;
    }
    this._viser(p);
  }
  fin(p) {
    const { jeu } = this;
    if (this.poses) { jeu.fantome(null); this.dernier = null; jeu.valider('batiment'); return; }
    // Toucher une maison déjà là, c'est vouloir la modifier.
    if (!this.bouge && this.touche) { jeu.fantome(null); jeu.choisir(this.touche); return; }
    this._viser(p);
    if (this._poser()) { this.dernier = null; jeu.valider('batiment'); }
    else { jeu.fantome(null); if (this.place) jeu.dire('Pas assez de place ici.'); }
  }
  annule() { this.jeu.fantome(null); if (this.poses) this.jeu.valider('batiment'); this.poses = 0; }
  quitter() { this.jeu.fantome(null); }
}

/** Planter : un arbre au toucher, un bois en glissant. */
export class Planter {
  constructor(jeu) { this.jeu = jeu; this.type = 'tilleul'; }
  _planter(x, z) {
    const { jeu } = this, e = ESSENCES[this.type];
    if (!placeLibre(jeu.ville, jeu.monde.lieu, x, z, e.r)) return false;
    jeu.ville.arbres.push({ k: this.type, x: arrondi(x), z: arrondi(z), h: arrondi(e.h[0] + Math.random() * (e.h[1] - e.h[0])), r: arrondi(Math.random() * 6.28) });
    jeu.appliquer();
    return true;
  }
  debut(p) { this.jeu.choisir(null); this.avant = p.sol; this.n = 0; if (p.sol && this._planter(p.sol.x, p.sol.z)) this.n++; }
  glisse(p, dernier = true) {
    if (!p.sol || !dernier) return;
    if (this.avant && ecart(p.sol, this.avant) < ESSENCES[this.type].r * 1.7) return;
    this.avant = p.sol;
    const j = ESSENCES[this.type].r * 0.5;
    if (this._planter(p.sol.x + (Math.random() - 0.5) * j, p.sol.z + (Math.random() - 0.5) * j)) this.n++;
  }
  fin() { if (this.n) this.jeu.valider('arbre'); else this.jeu.dire('Pas la place pour un arbre ici.'); }
  annule() { if (this.n) this.jeu.valider('arbre'); }
}

/** Décorer : une pièce au toucher ; lampadaires et voitures se répètent en glissant. */
const REPETE = { lampadaire: 17, voiture: 5.6, jardiniere: 6, banc: 14, marche: 5, terrasse: 3.4, paille: 5 };
export class Decorer {
  constructor(jeu) { this.jeu = jeu; this.type = 'lampadaire'; }
  _poser(p) {
    const { jeu } = this, o = rangerObjet(this.type, p.sol.x, p.sol.z, jeu.versCamera(), jeu.monde.lieu);
    if (!placeLibre(jeu.ville, jeu.monde.lieu, o.x, o.z, OBJETS[this.type].r, { k: this.type })) return false;
    if (OBJETS[this.type].teintes) o.c = Math.floor(Math.random() * OBJETS[this.type].teintes.length);
    for (const c of ['x', 'z']) o[c] = arrondi(o[c]);
    o.rot = Math.round(o.rot * 1e3) / 1e3;
    jeu.ville.objets.push(o);
    this.dernier = o; this.n++;
    jeu.appliquer();
    return true;
  }
  debut(p) { this.jeu.choisir(null); this.n = 0; this.dernier = null; this.touche = this.jeu.designer(p, 'objet'); if (p.sol && !this.touche) this._poser(p); }
  glisse(p, dernier = true) {
    const pas = REPETE[this.type];
    if (!dernier || !p.sol || !pas || (this.dernier && ecart(p.sol, this.dernier) < pas)) return;
    this._poser(p);
  }
  fin() {
    if (this.n) this.jeu.valider('objet');
    else if (this.touche) this.jeu.choisir(this.touche);
    else this.jeu.dire('Pas la place ici.');
  }
  annule() { if (this.n) this.jeu.valider('objet'); }
}

/** Sols : entourer une surface la remplit, tirer un trait peint une bande. */
export class Peindre {
  constructor(jeu) { this.jeu = jeu; this.type = 'place'; }
  debut(p) { this.jeu.choisir(null); this.brut = p.sol ? [[p.sol.x, p.sol.z]] : null; }
  glisse(p, dernier = true) {
    if (!p.sol || !this.brut) return;
    const d = this.brut[this.brut.length - 1];
    if (Math.hypot(d[0] - p.sol.x, d[1] - p.sol.z) > 0.9) this.brut.push([p.sol.x, p.sol.z]);
    if (!dernier || this.brut.length < 2) return;
    const s = solDepuisTrace(this.type, this.brut);
    this.jeu.reperes.trait('sol', s.pts, { largeur: s.plein ? 1 : 8, couleur: s.plein ? '#ffffff' : SOLS[this.type].teinte, ferme: s.plein, opacite: s.plein ? 0.95 : 0.8 });
  }
  fin() {
    const { jeu } = this;
    jeu.reperes.effacer('sol');
    if (!this.brut) return;
    const milieu = this.brut[Math.floor(this.brut.length / 2)], rive = jeu.monde.voirie.rive(milieu[0], milieu[1], 40);
    ajouterSol(jeu.ville, solDepuisTrace(this.type, this.brut, rive ? { x: rive.tz, z: -rive.tx } : null));
    jeu.valider('sol');
  }
  annule() { this.brut = null; this.jeu.reperes.effacer('sol'); }
}

/** Gommer : ce qui passe sous le doigt s'en va. */
export class Gommer {
  constructor(jeu) { this.jeu = jeu; }
  get rayon() { return Math.min(6, Math.max(1.6, this.jeu.camera.actuel.distance * 0.017)); }
  _passer(p) {
    if (!p.sol) return;
    const { jeu } = this, r = this.rayon;
    jeu.reperes.cercle('gomme', p.sol.x, p.sol.z, r, { largeur: 0.35, couleur: '#c8553d' });
    // Le toit que l'on touche compte autant que le sol derrière lui.
    const b = jeu.designer(p, 'batiment');
    let parti = false;
    if (b) { jeu.ville.batiments = jeu.ville.batiments.filter((q) => q.id !== b.id); parti = true; }
    else parti = gommer(jeu.ville, p.sol.x, p.sol.z, r);
    if (parti) { this.n++; jeu.appliquer(); }
    return parti;
  }
  debut(p) { this.jeu.choisir(null); this.n = 0; this.bouge = false; this._passer(p); }
  glisse(p, dernier = true) { this.bouge = true; if (dernier) this._passer(p); }
  fin(p) {
    this.jeu.reperes.effacer('gomme');
    // Un sol peint ne part que si l'on vise lui, et lui seul.
    if (!this.n && !this.bouge && p.sol && gommerSol(this.jeu.ville, p.sol.x, p.sol.z)) this.n++;
    if (this.n) this.jeu.valider('gomme');
  }
  annule() { this.jeu.reperes.effacer('gomme'); if (this.n) this.jeu.valider('gomme'); }
}

