/*
 * batiments — les bâtiments à l'écran : un maillage chacun, pour les saisir,
 * les glisser et les recolorer sans toucher aux autres. Une seule matière.
 */
import { CATALOGUE, FACADES, TOITS, VOLETS } from './catalogue.js';
import { Macon, creerMatiereBatie } from './macon.js';
import { srgb } from '../moteur/core/color.js';
import { randomStream as suite } from '../moteur/core/groundSeed.js';

const ATLAS = { l: 1024, h: 1024, rang: 64 };

/** Les enseignes : un seul atlas de textes, dessinés avec les polices du système. */
class Enseignes {
  constructor(THREE) {
    this.toile = document.createElement('canvas');
    this.toile.width = ATLAS.l; this.toile.height = ATLAS.h;
    this.g = this.toile.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.toile);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.places = new Map();
    this.x = this.y = 0;
    this.matiere = new THREE.MeshLambertMaterial({ map: this.texture, transparent: true, alphaTest: 0.05, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  }

  /** Bornes UV d'un texte, dessiné à la première demande. */
  place({ texte, encre, fonte, l, h }) {
    const cle = `${texte}|${encre}|${fonte}`;
    const deja = this.places.get(cle);
    if (deja) return deja;
    const large = Math.min(ATLAS.l, Math.ceil((l / h) * ATLAS.rang));
    if (this.x + large > ATLAS.l) { this.x = 0; this.y += ATLAS.rang; }
    const { g, x, y } = this;
    g.fillStyle = encre;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = fonte === 'sans' ? '700 46px "Avenir Next", "Helvetica Neue", sans-serif' : '600 46px "Baskerville", "Georgia", serif';
    try { g.letterSpacing = '3px'; } catch { /* ancien Safari */ }
    g.fillText(texte, x + large / 2, y + ATLAS.rang / 2 + 3, large - 6);
    const uv = { u0: x / ATLAS.l, u1: (x + large) / ATLAS.l, v0: 1 - (y + ATLAS.rang) / ATLAS.h, v1: 1 - y / ATLAS.h };
    this.places.set(cle, uv);
    this.x += large;
    this.texture.needsUpdate = true;
    return uv;
  }

  geometrie(THREE, liste) {
    const p = [], uv = [], n = [];
    for (const e of liste) {
      const [a, b, c, d] = e.coins, r = this.place(e);
      const ux = b[0] - a[0], uz = b[2] - a[2], l = Math.hypot(ux, uz) || 1;
      const t = [[r.u0, r.v0], [r.u1, r.v0], [r.u1, r.v1], [r.u0, r.v1]];
      [[a, 0], [b, 1], [c, 2], [a, 0], [c, 2], [d, 3]].forEach(([q, i]) => { p.push(...q); uv.push(...t[i]); n.push(-uz / l, 0, ux / l); });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return g;
  }
}

/** Ce dont dépend la forme : deux bâtiments de même clé partagent leur géométrie. */
const cleForme = (b) => [b.type, b.l, b.p, b.niveaux, b.mur, b.toit, b.volet, b.graine].join('|');

/** Assemble un bâtiment. @returns {Macon} */
export function batir(b) {
  const t = CATALOGUE[b.type], m = new Macon(), r = suite(b.graine + 77);
  const toit = TOITS[b.toit % TOITS.length];
  t.batir(m, {
    l: b.l, p: b.p, niveaux: b.niveaux, r: Array.from({ length: 8 }, r),
    mur: srgb(FACADES[b.mur % FACADES.length]), toit: srgb(toit.teinte), matToit: toit.matiere, volet: srgb(VOLETS[b.volet % VOLETS.length]),
  });
  return m;
}

export class Batiments {
  constructor({ THREE, scene }) {
    this.THREE = THREE;
    this.groupe = new THREE.Group();
    scene.add(this.groupe);
    this.matiere = creerMatiereBatie(THREE);
    this.enseignes = new Enseignes(THREE);
    this.parId = new Map();
    this._formes = new Map();
    this._sauts = new Map();
  }

  _forme(b) {
    const cle = cleForme(b);
    let f = this._formes.get(cle);
    if (!f) {
      const m = batir(b), geo = m.toGeometry(this.THREE, `bati-${b.type}`);
      geo.computeBoundingBox(); geo.computeBoundingSphere();
      f = { cle, geo, texte: m.enseignes.length ? this.enseignes.geometrie(this.THREE, m.enseignes) : null, usages: 0 };
      this._formes.set(cle, f);
    }
    return f;
  }

  _rendre(forme) {
    if (--forme.usages > 0) return;
    forme.geo.dispose(); forme.texte?.dispose();
    this._formes.delete(forme.cle);
  }

  /** Un objet 3D autonome : le fantôme sous le doigt, une vignette. */
  objet(b) {
    const f = this._forme(b), { THREE } = this;
    f.usages++;
    const o = new THREE.Mesh(f.geo, this.matiere);
    o.castShadow = o.receiveShadow = true;
    if (f.texte) o.add(new THREE.Mesh(f.texte, this.enseignes.matiere));
    o.userData.forme = f;
    return o;
  }

  liberer(o) { this._rendre(o.userData.forme); o.removeFromParent(); }

  poser(o, b) { o.position.set(b.x, b.y ?? 0, b.z); o.rotation.y = b.rot; o.updateMatrixWorld(); }

  /** Aligne l'écran sur la liste ; `animer` fait surgir les nouveaux venus. */
  actualiser(liste, animer = true) {
    const vus = new Set();
    for (const b of liste) {
      vus.add(b.id);
      let o = this.parId.get(b.id);
      const neuf = !o;
      if (o && o.userData.forme.cle !== cleForme(b)) { this.liberer(o); o = null; }
      if (!o) {
        o = this.objet(b);
        o.userData.id = b.id;
        this.groupe.add(o);
        this.parId.set(b.id, o);
        if (animer) this._sauts.set(b.id, { t: 0, neuf });
      }
      this.poser(o, b);
    }
    for (const [id, o] of this.parId) if (!vus.has(id)) { this.liberer(o); this.parId.delete(id); this._sauts.delete(id); }
  }

  /** Petit ressort à la pose. @returns {boolean} vrai tant que quelque chose bouge. */
  avancer(dt) {
    if (!this._sauts.size) return false;
    for (const [id, s] of this._sauts) {
      const o = this.parId.get(id);
      s.t += dt / 0.42;
      if (!o || s.t >= 1) { o?.scale.set(1, 1, 1); this._sauts.delete(id); continue; }
      const e = 1 - Math.exp(-6 * s.t) * Math.cos(11 * s.t), depart = s.neuf ? 0.25 : 0.88;
      o.scale.set(1, depart + (1 - depart) * e, 1);
    }
    return true;
  }

  /** Bâtiment touché par un rayon. */
  toucher({ origine, direction }) {
    this._lanceur ??= new this.THREE.Raycaster();
    this._lanceur.set(origine, direction);
    const h = this._lanceur.intersectObjects(this.groupe.children, false)[0];
    return h ? { id: h.object.userData.id, distance: h.distance } : null;
  }

  nuit(v) {
    this.matiere.userData.uNuit.value = v;
    this.enseignes.matiere.emissive.setRGB(v * 0.5, v * 0.42, v * 0.3);
    this.enseignes.matiere.emissiveMap ??= this.enseignes.texture;
  }
}
