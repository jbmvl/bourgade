/*
 * scene — le rendu : table, lumière, heures, ombres et cadence.
 *
 * L'ombre n'est recalculée que lorsque la ville, l'heure ou le cadrage changent,
 * et la résolution baisse d'elle-même si la tablette peine : ce sont les deux
 * réglages qui tiennent la fluidité sur iPad.
 */
import { FOND } from '../monde/terrain.js';
import { TAILLE } from '../monde/relief.js';

/** `azimut`/`hauteur` du soleil en degrés ; `nuit` allume fenêtres et lampadaires. */
export const HEURES = {
  matin: { nom: 'Matin', soleil: '#ffdcae', force: 2.7, azimut: -62, hauteur: 30, ciel: '#dbe5ee', sol: '#c6b698', ambiance: 1.95, fond: '#ece2d3', nuit: 0 },
  midi: { nom: 'Journée', soleil: '#fff3e0', force: 2.5, azimut: 38, hauteur: 50, ciel: '#e4ebf1', sol: '#c9bda4', ambiance: 2.05, fond: '#e6e3da', nuit: 0 },
  soir: { nom: 'Soir', soleil: '#ffc08a', force: 3.6, azimut: 68, hauteur: 23, ciel: '#c9c4da', sol: '#c9a78e', ambiance: 2.4, fond: '#ecd3bd', nuit: 0.3 },
  nuit: { nom: 'Nuit', soleil: '#c3cde6', force: 0.85, azimut: -40, hauteur: 48, ciel: '#8f9cc0', sol: '#645f70', ambiance: 1.0, fond: '#39405a', nuit: 1 },
};
const COULEURS = ['soleil', 'ciel', 'sol', 'fond'], NOMBRES = ['force', 'azimut', 'hauteur', 'ambiance', 'nuit'];

/** Au plus loin, la carte d'ombre couvre le plateau entier, coins compris. */
const RAYON_OMBRE = TAILLE * 0.74;

export class Scene {
  constructor({ THREE, toile }) {
    this.THREE = THREE;
    const r = (this.rendu = new THREE.WebGLRenderer({ canvas: toile, antialias: true, powerPreference: 'high-performance' }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.0;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color();
    this.ciel = new THREE.HemisphereLight('#fff', '#fff', 1);
    this.soleil = new THREE.DirectionalLight('#fff', 1);
    this.soleil.castShadow = true;
    this.soleil.shadow.mapSize.set(2048, 2048);
    this.soleil.shadow.normalBias = 0.12;
    this.soleil.shadow.radius = 2.2;
    this.scene.add(this.ciel, this.soleil, this.soleil.target);
    this._monterTable();

    this.densite = Math.min(2, window.devicePixelRatio || 1);
    this._lent = this._vite = 0;
    this._cadre = null;
    /** Reçoit la part de nuit, de 0 à 1, à chaque changement d'heure. */
    this.surNuit = [];
    this.heure = 'midi';
    this.etat = this._lireHeure('midi');
    this._appliquer();
  }

  _lireHeure(nom) {
    const h = HEURES[nom], e = {};
    for (const c of COULEURS) e[c] = new this.THREE.Color(h[c]);
    for (const n of NOMBRES) e[n] = h[n];
    return e;
  }

  reglerHeure(nom, direct = false) {
    if (!HEURES[nom]) nom = 'midi';
    this.heure = nom;
    this._passage = { de: this.etat, vers: this._lireHeure(nom), t: direct ? 1 : 0 };
    if (direct) this._passer(0);
  }

  _passer(dt) {
    const p = this._passage;
    if (!p) return;
    p.t = Math.min(1, p.t + dt / 1.4);
    const k = p.t * p.t * (3 - 2 * p.t), e = {};
    for (const c of COULEURS) e[c] = p.de[c].clone().lerp(p.vers[c], k);
    for (const n of NOMBRES) e[n] = p.de[n] + (p.vers[n] - p.de[n]) * k;
    this.etat = e;
    this._appliquer();
    if (p.t >= 1) this._passage = null;
  }

  _appliquer() {
    const e = this.etat, D = Math.PI / 180;
    this.soleil.color.copy(e.soleil); this.soleil.intensity = e.force;
    this.ciel.color.copy(e.ciel); this.ciel.groundColor.copy(e.sol); this.ciel.intensity = e.ambiance;
    this.scene.background.copy(e.fond);
    this.table.material.color.copy(e.fond);
    this.direction = new this.THREE.Vector3(Math.sin(e.azimut * D) * Math.cos(e.hauteur * D), Math.sin(e.hauteur * D), Math.cos(e.azimut * D) * Math.cos(e.hauteur * D));
    this._cadre = null;
    for (const f of this.surNuit) f(e.nuit);
  }

  /** La table : un disque de la couleur du fond, assombri au contact du socle. */
  _monterTable() {
    const { THREE } = this;
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
    g.filter = 'blur(9px)';
    g.fillStyle = 'rgba(60,45,35,.5)';
    const l = 256 / 2.6;
    // Safari ignore `filter` : l'ombre portée du canvas fait le même flou.
    g.filter = 'none'; g.shadowColor = 'rgba(60,45,35,.62)'; g.shadowBlur = 26; g.shadowOffsetX = 1000;
    g.fillRect(128 - l / 2 - 1000, 128 - l / 2, l, l);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
    this.table = new THREE.Mesh(new THREE.PlaneGeometry(TAILLE * 2.6, TAILLE * 2.6), m);
    this.table.rotation.x = -Math.PI / 2;
    this.table.position.y = FOND - 0.05;
    this.scene.add(this.table);
  }

  /** La ville a changé : l'ombre est à refaire. */
  ombrer() { this._cadre = null; }

  /** Cadre l'ombre sur ce que l'on regarde, sur une grille large pour ne pas la refaire à chaque pas. */
  _cadrer(vue) {
    const rayon = Math.min(RAYON_OMBRE, Math.max(60, 60 * 1.35 ** Math.ceil(Math.log((vue.distance * 0.75) / 60) / Math.log(1.35))));
    const pas = rayon * 0.25;
    const x = rayon === RAYON_OMBRE ? 0 : Math.round(vue.x / pas) * pas, z = rayon === RAYON_OMBRE ? 0 : Math.round(vue.z / pas) * pas;
    const cle = `${rayon}|${x}|${z}`;
    if (cle === this._cadre) return;
    this._cadre = cle;
    const s = this.soleil, c = s.shadow.camera;
    c.left = c.bottom = -rayon; c.right = c.top = rayon; c.near = 10; c.far = 1100;
    c.updateProjectionMatrix();
    s.target.position.set(x, 0, z);
    s.position.copy(this.direction).multiplyScalar(550).add(s.target.position);
    s.target.updateMatrixWorld();
    s.shadow.bias = -0.00012 * (rayon / 60);
    this.rendu.shadowMap.needsUpdate = true;
  }

  redimensionner(l, h) {
    this.l = l; this.h = h;
    this.rendu.setPixelRatio(this.densite);
    this.rendu.setSize(l, h, false);
  }

  rendre(camera, dt) {
    this._passer(dt);
    this._cadrer(camera.actuel);
    this.rendu.render(this.scene, camera.objet);
    this._mesurer(dt);
  }

  /** Baisse ou relève la densité de pixels selon la cadence tenue. */
  _mesurer(dt) {
    if (dt > 0.25) return;
    if (dt > 0.024) { this._lent++; this._vite = 0; } else { this._vite++; this._lent = Math.max(0, this._lent - 0.5); }
    const max = Math.min(2, window.devicePixelRatio || 1);
    if (this._lent > 45 && this.densite > 1) this.densite = Math.max(1, this.densite - 0.25);
    else if (this._vite > 900 && this.densite < max) this.densite = Math.min(max, this.densite + 0.25);
    else return;
    this._lent = this._vite = 0;
    this.redimensionner(this.l, this.h);
  }
}
