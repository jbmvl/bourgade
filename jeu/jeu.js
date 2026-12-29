/*
 * jeu — le chef d'orchestre : la ville en cours, l'outil en main, ce qui est
 * choisi, l'histoire et la sauvegarde. L'interface et les outils passent par lui.
 */
import { Scene } from './scene.js';
import { Camera } from './camera.js';
import { Monde } from './monde.js';
import { Reperes } from './reperes.js';
import { Batir, Decorer, Gommer, Main, Peindre, Planter, Tracer, coinsDe } from './outils.js';
import { Coffre, Histoire, lireVille, villeVierge } from './ville.js';
import { ebauche } from './ebauche.js';
import { VILLE as MONTREUIL_BELLAY } from '../lieux/montreuil-bellay.ville.js';
import { emprise, estLibre, implanter } from '../bati/implantation.js';
import { OBJETS } from '../decor/modeles.js';
import { degagerBatiment, placeLibre, rangerObjet } from './regles.js';

const arrondi = (v) => Math.round(v * 100) / 100;

export class Jeu {
  constructor({ THREE, toile, stockage }) {
    this.THREE = THREE;
    this.scene = new Scene({ THREE, toile });
    this.coffre = new Coffre(stockage);
    this.histoire = new Histoire();
    this.ville = villeVierge();
    this.monde = new Monde({ THREE, scene: this.scene.scene, carte: this.ville.carte });
    this.monde.decor.occupe = (x, z) => this.ville.batiments.some((b) => Math.hypot(b.x - x, b.z - z) < Math.hypot(b.l, b.p) / 2 + 2);
    this.scene.surNuit.push((v) => this.monde.nuit(v));
    this.camera = new Camera({ THREE, toile, terrain: this.monde.terrain });
    this.reperes = new Reperes({ THREE, scene: this.scene.scene, terrain: this.monde.terrain });
    this.outils = { main: new Main(this), route: new Tracer(this), batir: new Batir(this), planter: new Planter(this), decor: new Decorer(this), sol: new Peindre(this), gomme: new Gommer(this) };
    this.choix = null;
    /** Rappels de l'interface. */
    this.surChange = () => {}; this.surMessage = () => {};
    this._refus = new THREE.MeshLambertMaterial({ color: '#d2533f', transparent: true, opacity: 0.6 });
    this.prendre('main');

    const taille = () => { const l = innerWidth, h = innerHeight; this.scene.redimensionner(l, h); this.camera.redimensionner(l, h); };
    addEventListener('resize', taille);
    taille();
    addEventListener('pagehide', () => this.sauver());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.sauver(); });
  }

  graine() { return Math.floor(Math.random() * 1e6) + 1; }
  versCamera() { return this.camera.voulu.azimut; }
  dire(texte, annulable = false) { this.surMessage(texte, annulable); }

  // --- Villes -----------------------------------------------------------------

  /** Reprend la dernière ville, ou commence sur l'ébauche de Montreuil-Bellay. */
  demarrer() {
    let v = null, id = this.coffre.courante();
    try { v = id ? this.coffre.ouvrir(id) : null; } catch { v = null; }
    if (v) this.charger(v, id); else this.charger(this.montreuilBellay({ complet: false }), this.coffre.nouvelId());
  }

  /** Une copie neuve du bourg relevé : le joueur modifie la sienne. */
  montreuilBellay({ complet }) { return lireVille(JSON.stringify(complet ? MONTREUIL_BELLAY : ebauche(MONTREUIL_BELLAY))); }

  charger(ville, id) {
    this.choisir(null);
    this.id = id; this.ville = ville;
    this.monde.actualiser(ville, { animer: false });
    this.histoire.repartir(ville);
    this.scene.reglerHeure(ville.heure, true);
    this.scene.ombrer();
    Object.assign(this.camera.voulu, { x: 4, z: 22, distance: 330, azimut: 0.5, bascule: -0.2 }, ville.vue);
    this.camera.borner();
    Object.assign(this.camera.actuel, this.camera.voulu, { y: 5 });
    this.surChange('ville');
  }

  nouvelle(options) { this.sauver(); this.charger(villeVierge({ ...options, graine: this.graine() % 9973 }), this.coffre.nouvelId()); this.sauver(); }
  ouvrir(id) { this.sauver(); const v = this.coffre.ouvrir(id); if (v) { this.charger(v, id); this.sauver(); } }
  importer(texte) { const v = lireVille(texte); this.sauver(); this.charger(v, this.coffre.nouvelId()); this.sauver(); }
  exporter() { this._vue(); return JSON.stringify(this.ville); }
  _vue() { const { x, z, distance, azimut, bascule } = this.camera.voulu; this.ville.vue = { x: arrondi(x), z: arrondi(z), distance: arrondi(distance), azimut: arrondi(azimut), bascule: arrondi(bascule) }; }
  sauver() {
    clearTimeout(this._minuterie);
    if (!this.id) return;
    this._vue();
    if (!this.coffre.sauver(this.id, this.ville) && !this._averti) { this._averti = true; this.dire("L'appareil refuse d'enregistrer : exportez votre ville depuis le menu."); }
  }

  // --- Modifier ---------------------------------------------------------------

  /** Répercute la ville à l'écran, au milieu d'un geste. */
  appliquer(options) { if (this.monde.actualiser(this.ville, options)) this.scene.ombrer(); }

  /** Clôt un geste : écran, histoire, sauvegarde. */
  valider(quoi) {
    this.appliquer();
    this.histoire.noter(this.ville);
    clearTimeout(this._minuterie);
    this._minuterie = setTimeout(() => this.sauver(), 700);
    this._marquer();
    this.surChange(quoi);
  }

  _rejouer(fait) {
    if (!fait) return;
    this.choisir(null);
    this.appliquer();
    clearTimeout(this._minuterie);
    this._minuterie = setTimeout(() => this.sauver(), 700);
    this.surChange('histoire');
  }
  annuler() { this._rejouer(this.histoire.annuler(this.ville)); }
  retablir() { this._rejouer(this.histoire.retablir(this.ville)); }

  regler(heure) { this.ville.heure = heure; this.scene.reglerHeure(heure); this.surChange('heure'); this.sauver(); }

  // --- Outils et sélection ----------------------------------------------------

  prendre(nom) {
    this.outil?.quitter?.();
    this.nomOutil = nom;
    this.outil = this.camera.outil = this.outils[nom];
    this.reperes.effacer();
    this.choisir(null);
    this.surChange('outil');
  }

  /** Ce que l'on touche : `{genre, id}` pour un bâtiment, `{genre, objet}` pour une pièce. */
  designer(p, genre = null) {
    const b = genre === 'objet' ? null : this.monde.batiments.toucher(p);
    if (!p.sol) return b ? { genre: 'batiment', id: b.id } : null;
    const dSol = p.origine.distanceTo(p.sol);
    if (genre !== 'batiment') {
      // Une pièce est petite et le doigt large : on vise le rayon à mi-hauteur.
      let mieux = null;
      for (const o of this.ville.objets) {
        const y = this.monde.terrain.surfaceElevationAtLocal(o.x, o.z) + 0.8;
        const v = new this.THREE.Vector3(o.x, y, o.z).sub(p.origine), t = v.dot(p.direction);
        const d = v.addScaledVector(p.direction, -t).length() - (OBJETS[o.k]?.r ?? 1) * 0.7;
        if (d < Math.max(0.3, t * 0.006) && (!b || t < b.distance) && (!mieux || d < mieux.d)) mieux = { d, o };
      }
      if (mieux) return { genre: 'objet', objet: mieux.o };
    }
    return b && b.distance < dSol + 1 ? { genre: 'batiment', id: b.id } : null;
  }

  estChoisi(v) { return !!this.choix && this.choix.genre === v.genre && this.choix.id === v.id && this.choix.objet === v.objet; }

  choisir(v) {
    if (!v && !this.choix) return;
    this.choix = v;
    this._marquer();
    this.surChange('choix');
  }

  /** Le bâtiment ou l'objet choisi, dans les données. */
  get cible() {
    const c = this.choix;
    if (!c) return null;
    return c.genre === 'batiment' ? this.ville.batiments.find((b) => b.id === c.id) ?? null : this.ville.objets.includes(c.objet) ? c.objet : null;
  }

  _marquer() {
    const c = this.cible;
    if (!c) { this.reperes.effacer('choix'); return; }
    if (this.choix.genre === 'batiment') this.reperes.trait('choix', coinsDe({ ...c, l: c.l + 1.6, p: c.p + 1.6 }), { ferme: true, largeur: 0.45, couleur: '#fff6e0', cache: true });
    else this.reperes.cercle('choix', c.x, c.z, (OBJETS[c.k]?.r ?? 1) + 0.5, { largeur: 0.3, couleur: '#fff6e0' });
  }

  /** Aperçu d'un bâtiment sous le doigt ; `null` le retire. */
  fantome(b, ok = true) {
    const { batiments } = this.monde;
    if (this._fantome) { batiments.liberer(this._fantome); this._fantome = null; }
    if (!b) { this.reperes.effacer('emprise'); return; }
    const o = (this._fantome = batiments.objet(b));
    batiments.poser(o, { ...b, y: this.monde.coter(b) });
    o.castShadow = false;
    if (!ok) o.material = this._refus;
    this.scene.scene.add(o);
    this.reperes.trait('emprise', coinsDe({ ...emprise(b) }), { ferme: true, largeur: 0.4, cache: true, couleur: ok ? '#fff6e0' : '#d2533f' });
  }

  // --- Déplacer ---------------------------------------------------------------

  saisir(v, p) {
    const c = this.cible;
    if (!c) return;
    this._prise = { v, origine: structuredClone(c), dx: p.sol ? c.x - p.sol.x : 0, dz: p.sol ? c.z - p.sol.z : 0, place: null };
    // Saisir par le toit vise le sol loin derrière : au-delà de l'emprise, on recentre.
    if (Math.hypot(this._prise.dx, this._prise.dz) > 14) this._prise.dx = this._prise.dz = 0;
    this.reperes.effacer('choix');
    if (v.genre === 'batiment') this.monde.actualiser({ ...this.ville, batiments: this.ville.batiments.filter((b) => b.id !== c.id) }, { animer: false });
    this.scene.ombrer();
  }

  deplacer(p) {
    const g = this._prise;
    if (!g || !p.sol) return;
    const x = p.sol.x + g.dx, z = p.sol.z + g.dz;
    if (g.v.genre === 'batiment') {
      g.place = implanter(g.origine, x, z, this.monde.lieu, this.ville.batiments, { glisse: 5 });
      this.fantome(g.place.b, g.place.ok);
      return;
    }
    const o = rangerObjet(g.origine.k, x, z, g.origine.rot, this.monde.lieu), c = g.v.objet;
    if (!placeLibre(this.ville, this.monde.lieu, o.x, o.z, OBJETS[o.k].r, { k: o.k, saufObjet: c })) return;
    Object.assign(c, { x: arrondi(o.x), z: arrondi(o.z), rot: o.rot });
    this.appliquer({ animer: false });
  }

  lacher() {
    const g = this._prise;
    this._prise = null;
    if (!g) return;
    this.fantome(null);
    if (g.v.genre === 'batiment') {
      if (g.place?.ok) {
        const b = this.ville.batiments.find((q) => q.id === g.v.id), n = g.place.b;
        Object.assign(b, n, { x: arrondi(n.x), z: arrondi(n.z), l: arrondi(n.l), rot: Math.round(n.rot * 1e4) / 1e4 });
        degagerBatiment(this.ville, b);
      } else if (g.place) this.dire('Pas assez de place : le bâtiment est revenu.');
    }
    this.valider('deplacer');
  }

  // --- Modifier la sélection ----------------------------------------------------

  /** Change des champs du choix ; refusé si le résultat ne tient plus en place. */
  modifier(champs) {
    const c = this.cible;
    if (!c) return;
    if (this.choix.genre === 'batiment') {
      const n = { ...c, ...champs };
      if (('l' in champs || 'rot' in champs) && !estLibre(n, this.monde.lieu, this.ville.batiments)) { this.dire('Pas assez de place pour cela.'); return; }
      this.ville.batiments = this.ville.batiments.map((b) => (b === c ? n : b));
    } else Object.assign(c, champs);
    this.valider('modifier');
  }

  pivoter(angle = Math.PI / 12) {
    const c = this.cible;
    if (!c) return;
    // Un bâtiment à la rue se retourne ; un bâtiment libre pivote par petits pas.
    if (this.choix.genre === 'batiment' && !c.libre) this.modifier({ rot: c.rot + Math.PI });
    else this.modifier({ rot: Math.round((c.rot + angle) * 1e4) / 1e4 });
  }

  dupliquer() {
    const c = this.cible;
    if (!c || this.choix.genre !== 'batiment') return;
    const r = implanter({ ...c, id: 'copie', graine: this.graine() }, c.x + Math.cos(c.rot) * (c.l + 0.5), c.z - Math.sin(c.rot) * (c.l + 0.5), this.monde.lieu, this.ville.batiments, { glisse: 40 });
    if (!r.ok) { this.dire('Pas de place à côté.'); return; }
    const b = { ...r.b, id: this.ville.suivant++, x: arrondi(r.b.x), z: arrondi(r.b.z), l: arrondi(r.b.l) };
    degagerBatiment(this.ville, b);
    this.ville.batiments.push(b);
    this.choix = { genre: 'batiment', id: b.id };
    this.valider('dupliquer');
    this.surChange('choix');
  }

  supprimer() {
    const c = this.cible;
    if (!c) return;
    if (this.choix.genre === 'batiment') this.ville.batiments = this.ville.batiments.filter((b) => b !== c);
    else this.ville.objets = this.ville.objets.filter((o) => o !== c);
    this.choisir(null);
    this.valider('supprimer');
  }

  /** Cadre toute la ville. */
  cadrer() {
    const pts = [...this.ville.routes.flatMap((r) => r.pts), ...this.ville.batiments.map((b) => [b.x, b.z])];
    if (!pts.length) { this.camera.allerA({ x: 0, z: 0, distance: 330, bascule: 0 }); return; }
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    const [a, b, c, d] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    this.camera.allerA({ x: (a + b) / 2, z: (c + d) / 2, distance: Math.max(110, Math.hypot(b - a, d - c) * 1.25), bascule: 0 });
  }

  image(dt) {
    if (this.monde.avancer(dt)) this.scene.ombrer();
    this.camera.avancer(dt);
    this.scene.rendre(this.camera, dt);
  }
}
