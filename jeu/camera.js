/*
 * camera — la vue et les gestes. Un doigt appartient à l'outil en cours ; deux
 * doigts déplacent, zooment et tournent ; trois inclinent. À la souris : molette
 * pour zoomer, clic droit pour tourner et incliner, clic du milieu pour glisser.
 *
 * Deux états : `voulu` suit le doigt au plus juste, la vue réelle le rattrape en
 * douceur. Tous les calculs de geste se font sur l'état voulu.
 */
import { TAILLE } from '../monde/relief.js';

const CHAMP = 30;
export const ZOOM = { min: 26, max: TAILLE * 1.48 };
/** Un doigt immobile n'est confié à l'outil qu'après ce délai : le second doigt arrive toujours un peu après. */
const ATTENTE_MS = 110;
const SEUIL_PX = 7;
const borner = (v, a, b) => Math.min(b, Math.max(a, v));

export class Camera {
  constructor({ THREE, toile, terrain }) {
    this.THREE = THREE;
    this.toile = toile;
    this.terrain = terrain;
    this.objet = new THREE.PerspectiveCamera(CHAMP, 1, 2, 2200);
    this._visee = this.objet.clone();
    this.voulu = { x: 0, z: 10, distance: 300, azimut: 0.5, bascule: 0 };
    this.actuel = { ...this.voulu, y: 0 };
    /** L'outil à qui l'on confie le doigt : `{debut, glisse, fin, annule, survol}`. */
    this.outil = null;
    this._doigts = new Map();
    this._ecouter();
  }

  /** De près, on regarde la rue ; de loin, le plan de la ville. */
  static inclinaison(v) {
    const t = borner(Math.log(v.distance / 40) / Math.log(400 / 40), 0, 1);
    return borner(0.48 + t * 0.36 + v.bascule, 0.16, 1.45);
  }

  redimensionner(l, h) {
    this.l = l; this.h = h;
    for (const c of [this.objet, this._visee]) {
      // En portrait, le champ s'ouvre pour garder la même largeur de ville.
      c.fov = l >= h ? CHAMP : CHAMP * Math.min(1.5, h / l);
      c.aspect = l / h;
      c.updateProjectionMatrix();
    }
  }

  _placer(camera, v, y) {
    const phi = Camera.inclinaison(v), r = v.distance * Math.cos(phi);
    camera.position.set(v.x + Math.sin(v.azimut) * r, y + v.distance * Math.sin(phi), v.z + Math.cos(v.azimut) * r);
    const sol = Math.max(0, this.terrain.surfaceElevationAtLocal(camera.position.x, camera.position.z)) + 4;
    if (this.terrain.dedans(camera.position.x, camera.position.z) && camera.position.y < sol) camera.position.y = sol;
    camera.lookAt(v.x, y, v.z);
    camera.updateMatrixWorld();
  }

  _hauteur(v) { return Math.max(0, this.terrain.surfaceElevationAtLocal(v.x, v.z)) + 1.5; }

  /** @returns {boolean} vrai si la vue bouge encore. */
  avancer(dt) {
    const a = this.actuel, v = this.voulu, k = 1 - Math.exp(-dt * (this._navigue ? 40 : 13));
    let ecart = 0;
    for (const c of ['x', 'z', 'distance', 'azimut', 'bascule']) {
      const d = v[c] - a[c];
      a[c] += d * k;
      ecart += Math.abs(d) * (c === 'azimut' || c === 'bascule' ? 100 : 1);
    }
    a.y += (this._hauteur(v) - a.y) * Math.min(1, dt * 5);
    this._placer(this.objet, a, a.y);
    return ecart > 0.02;
  }

  borner() {
    const v = this.voulu, m = TAILLE / 2;
    v.x = borner(v.x, -m, m); v.z = borner(v.z, -m, m);
    v.distance = borner(v.distance, ZOOM.min, ZOOM.max);
    v.bascule = borner(v.bascule, -0.6, 0.9);
  }

  allerA(cible) { Object.assign(this.voulu, cible); this.borner(); }

  // --- Du doigt au monde ------------------------------------------------------

  rayon(px, py, camera = this.objet) {
    const p = new this.THREE.Vector3((px / this.l) * 2 - 1, 1 - (py / this.h) * 2, 0.5).unproject(camera);
    return { origine: camera.position.clone(), direction: p.sub(camera.position).normalize() };
  }

  /** Le point du monde sous l'écran, avec son rayon. */
  viser(px, py) {
    const r = this.rayon(px, py);
    return { ecran: { x: px, y: py }, ...r, sol: this.terrain.viser(r.origine, r.direction) };
  }

  _surPlan(px, py) {
    const y = this._hauteur(this.voulu);
    this._placer(this._visee, this.voulu, y);
    const { origine, direction } = this.rayon(px, py, this._visee);
    if (direction.y > -0.02) return null;
    const t = Math.min((y - origine.y) / direction.y, 1200);
    return { x: origine.x + direction.x * t, z: origine.z + direction.z * t };
  }

  /** Le point sous (x0, y0) passe sous (x1, y1). */
  glisser(x0, y0, x1, y1) {
    const a = this._surPlan(x0, y0), b = this._surPlan(x1, y1);
    if (!a || !b) return;
    this.voulu.x += a.x - b.x; this.voulu.z += a.z - b.z;
    this.borner();
  }

  zoomer(facteur, px = this.l / 2, py = this.h / 2) {
    const avant = this.voulu.distance;
    const a = this._surPlan(px, py);
    this.voulu.distance = borner(avant * facteur, ZOOM.min, ZOOM.max);
    const b = this._surPlan(px, py);
    if (a && b) { this.voulu.x += a.x - b.x; this.voulu.z += a.z - b.z; }
    this.borner();
  }

  tourner(angle, px = this.l / 2, py = this.h / 2) {
    const a = this._surPlan(px, py);
    this.voulu.azimut += angle;
    const b = this._surPlan(px, py);
    if (a && b) { this.voulu.x += a.x - b.x; this.voulu.z += a.z - b.z; }
    this.borner();
  }

  // --- Gestes -----------------------------------------------------------------

  _ecouter() {
    const t = this.toile;
    const pos = (e) => { const r = t.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const etat = () => {
      const p = [...this._doigts.values()].slice(0, 2);
      const m = [...this._doigts.values()].reduce((s, d) => ({ x: s.x + d.x / this._doigts.size, y: s.y + d.y / this._doigts.size }), { x: 0, y: 0 });
      return p.length < 2 ? m : { ...m, ecart: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), angle: Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x) };
    };
    let outilActif = false, depart = null, attente = 0, geste = null, bouton = 0;

    const lancer = () => {
      clearTimeout(attente);
      if (outilActif || !depart) return;
      outilActif = true;
      this.outil?.debut?.(this.viser(depart.x, depart.y));
    };
    const abandonner = () => {
      clearTimeout(attente);
      if (outilActif) this.outil?.annule?.();
      outilActif = false; depart = null;
    };

    t.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { t.setPointerCapture(e.pointerId); } catch { /* pointeur synthétique */ }
      const p = pos(e);
      this._doigts.set(e.pointerId, p);
      bouton = e.pointerType === 'mouse' ? (e.button || (e.altKey ? 2 : 0)) : 0;
      if (this._doigts.size === 1 && !bouton) {
        depart = p;
        if (e.pointerType === 'touch') attente = setTimeout(lancer, ATTENTE_MS); else lancer();
      } else {
        abandonner();
        this._navigue = true;
        geste = etat();
      }
    });

    t.addEventListener('pointermove', (e) => {
      const p = pos(e);
      if (!this._doigts.has(e.pointerId)) {
        if (e.pointerType !== 'touch') this.outil?.survol?.(this.viser(p.x, p.y));
        return;
      }
      const avant = this._doigts.get(e.pointerId);
      this._doigts.set(e.pointerId, p);
      if (!this._navigue) {
        if (!outilActif && depart && Math.hypot(p.x - depart.x, p.y - depart.y) > SEUIL_PX) lancer();
        // Safari regroupe les points d'un geste rapide : sans eux, une courbe devient des cordes.
        if (outilActif) {
          const tous = e.getCoalescedEvents?.() ?? [];
          for (const c of tous.length > 1 ? tous : [e]) { const q = pos(c); this.outil?.glisse?.(this.viser(q.x, q.y), c === e || c === tous[tous.length - 1]); }
        }
        return;
      }
      if (this._doigts.size === 1) {
        if (bouton === 2) { this.tourner(-(p.x - avant.x) * 0.005); this.voulu.bascule += (p.y - avant.y) * 0.004; this.borner(); }
        else if (bouton === 1) this.glisser(avant.x, avant.y, p.x, p.y);
        return;
      }
      const g = etat();
      if (this._doigts.size >= 3) { this.voulu.bascule += (g.y - geste.y) * 0.006; this.borner(); }
      else {
        this.glisser(geste.x, geste.y, g.x, g.y);
        if (geste.ecart > 20 && g.ecart > 20) this.zoomer(geste.ecart / g.ecart, g.x, g.y);
        let da = g.angle - geste.angle;
        if (da > Math.PI) da -= 2 * Math.PI; else if (da < -Math.PI) da += 2 * Math.PI;
        this.tourner(da, g.x, g.y);
      }
      geste = g;
    });

    const lacher = (e) => {
      if (!this._doigts.has(e.pointerId)) return;
      const p = pos(e);
      this._doigts.delete(e.pointerId);
      if (!this._navigue) {
        if (e.type === 'pointercancel') abandonner();
        else {
          lancer();
          if (outilActif) this.outil?.fin?.(this.viser(p.x, p.y));
          outilActif = false; depart = null;
        }
      }
      if (!this._doigts.size) this._navigue = false; else geste = etat();
    };
    t.addEventListener('pointerup', lacher);
    t.addEventListener('pointercancel', lacher);
    t.addEventListener('pointerleave', () => { if (!this._doigts.size) this.outil?.survol?.(null); });
    t.addEventListener('contextmenu', (e) => e.preventDefault());
    t.addEventListener('wheel', (e) => {
      e.preventDefault();
      const p = pos(e);
      this.zoomer(Math.exp(borner(e.deltaY, -120, 120) * (e.ctrlKey ? 0.01 : 0.0022)), p.x, p.y);
    }, { passive: false });
    // Safari : le pincement de page passerait par-dessus le nôtre.
    for (const n of ['gesturestart', 'gesturechange']) document.addEventListener(n, (e) => e.preventDefault());
  }
}
