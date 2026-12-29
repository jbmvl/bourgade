/*
 * decor — arbres et mobilier, en instances : une forme, un appel de
 * dessin, quel qu'en soit le nombre. C'est ce qui permet de planter une forêt
 * sur une tablette.
 */
import { ESSENCES, OBJETS, prototypeArbre } from './modeles.js';
import { Lot } from './lot.js';
import { bruit } from '../monde/bruit.js';
import { defaultTheme } from '../moteur/themes/default.js';
import { advanceFoliageWind, createFoliageMaterial } from '../moteur/materials/foliageMaterial.js';
import { TREE_ASPECT } from '../moteur/layers/vegetationLayer.js';
import {
  createFurnitureMaterial, createGlowGeometry, createGlowMaterial, createLampGlassGeometries, createLampGlassMaterial,
  createLightPoolGeometry, createLightPoolMaterial, lampHeadFor,
} from '../moteur/layers/furnitureKit.js';

/** Silhouettes par essence : assez pour qu'un alignement ne se répète pas. */
const SILHOUETTES = 3;
const POP_S = 0.45;
/** Vent des arbres, au réglage de `vegetationLayer` (qui ne l'exporte pas). */
const VENT = 0.05;

export class Decor {
  constructor({ THREE, scene, terrain, voirie }) {
    Object.assign(this, { THREE, scene, terrain, voirie });
    this.matiere = createFurnitureMaterial(THREE);
    this.feuillage = createFoliageMaterial({ THREE, map: null, wind: true, windStrength: VENT * TREE_ASPECT, uprightNormals: true, cacheKey: 'bourgade-arbres' });
    this.lots = new Map();
    const lampe = defaultTheme.furniture.colors.lampWarm;
    // Le moteur fabrique le verre de tous ses modèles à la fois : chacun veut sa teinte.
    const verres = createLampGlassGeometries(THREE, new Proxy({}, { get: () => lampe }));
    this.verres = new Lot({ THREE, scene, geometrie: verres.streetLampClassic, matiere: createLampGlassMaterial(THREE), ombre: false });
    this.halos = new Lot({ THREE, scene, geometrie: createGlowGeometry(THREE), matiere: createGlowMaterial(THREE, { color: lampe }), ombre: false });
    this.nappes = new Lot({ THREE, scene, geometrie: createLightPoolGeometry(THREE), matiere: createLightPoolMaterial(THREE, { color: lampe }), ombre: false });
    this._vus = null;
    this._pousses = [];
    this.nuit(0);
  }

  _lot(cle, faire) {
    let l = this.lots.get(cle);
    if (!l) { l = new Lot({ THREE: this.THREE, scene: this.scene, ...faire() }); this.lots.set(cle, l); }
    return l;
  }
  lotArbre(k, i) { return this._lot(`a|${k}|${i}`, () => ({ geometrie: prototypeArbre(k, i).toGeometry(this.THREE, `arbre-${k}`), matiere: this.feuillage, teinte: true })); }
  lotObjet(k) { return this._lot(`o|${k}`, () => ({ geometrie: OBJETS[k].modele().toGeometry(this.THREE, `objet-${k}`), matiere: this.matiere, teinte: !!OBJETS[k].teintes })); }

  /** Cote de pose : la chaussée pour une voiture, le sol sinon. */
  cote(x, z) {
    const h = this.voirie.index?.query(x, z, 0.2);
    const y = this.terrain.surfaceElevationAtLocal(x, z);
    const c = h ? this.voirie.index.deckAt(h) : null;
    return c == null ? y : Math.max(y, c);
  }

  actualiser({ arbres, objets }, { animer = true } = {}) {
    const parLot = new Map(), vus = new Set(), pousses = [];
    const ajouter = (lot, x) => { if (!parLot.has(lot)) parLot.set(lot, []); parLot.get(lot).push(x); };
    for (const a of arbres) {
      if (!ESSENCES[a.k]) continue;
      const i = Math.abs(Math.floor(a.r * 1000)) % SILHOUETTES;
      const g = bruit(a.x * 3.1, a.z * 3.7, 3);
      ajouter(this.lotArbre(a.k, i), { x: a.x, z: a.z, y: this.terrain.surfaceElevationAtLocal(a.x, a.z) - 0.08, rot: a.r, e: a.h, teinte: [0.86 + g * 0.26, 0.9 + g * 0.16, 0.84 + g * 0.2], cle: `${a.k}${a.x}|${a.z}` });
    }
    const lampes = [];
    for (const o of objets) {
      const t = OBJETS[o.k];
      if (!t) continue;
      const y = this.cote(o.x, o.z);
      ajouter(this.lotObjet(o.k), { x: o.x, z: o.z, y, rot: o.rot, e: 1, teinte: t.teintes?.[(o.c ?? 0) % t.teintes.length], cle: `${o.k}${o.x}|${o.z}` });
      if (t.lampe) lampes.push({ x: o.x, z: o.z, y, rot: o.rot });
    }

    for (const lot of this.lots.values()) {
      const liste = parLot.get(lot) ?? [];
      lot.reserver(liste.length);
      liste.forEach((q, i) => {
        vus.add(q.cle);
        const neuf = animer && this._vus && !this._vus.has(q.cle);
        if (neuf) pousses.push({ lot, i, q, t: -Math.min(0.5, pousses.length * 0.02) });
        lot.placer(i, q.x, q.y, q.z, q.rot, q.e, neuf ? 0.01 : q.e);
        if (lot.teinte) { if (Array.isArray(q.teinte)) lot.maillage.setColorAt(i, lot._c.setRGB(...q.teinte)); else lot.teindre(i, q.teinte ?? '#fff'); }
      });
      lot.publier();
    }
    this._vus = vus;
    this._pousses = pousses;

    this.halos.reserver(lampes.length); this.verres.reserver(lampes.length); this.nappes.reserver(lampes.length);
    const tete = lampHeadFor('streetLampClassic').height;
    lampes.forEach((l, i) => { this.halos.placer(i, l.x, l.y + tete, l.z, 0, 3.4); this.verres.placer(i, l.x, l.y, l.z, l.rot, 1); this.nappes.placer(i, l.x, this.terrain.surfaceElevationAtLocal(l.x, l.z) + 0.25, l.z, 0, 13); });
    this.halos.publier(); this.verres.publier(); this.nappes.publier();
    this.nuit(this._nuit);
  }

  nuit(v) {
    this._nuit = v;
    this.verres.matiere.opacity = v;
    this.halos.matiere.uniforms.uOpacity.value = v * 0.75;
    this.nappes.matiere.uniforms.uOpacity.value = v * 0.55;
    for (const l of [this.halos, this.nappes, this.verres]) if (l.maillage) l.maillage.visible = v > 0.02 && l.maillage.count > 0;
  }

  avancer(dt) {
    advanceFoliageWind(this.feuillage, dt);
    if (!this._pousses.length) return false;
    const lots = new Set();
    this._pousses = this._pousses.filter((p) => {
      p.t += dt / POP_S;
      const t = Math.min(1, Math.max(0, p.t));
      const e = t >= 1 ? 1 : Math.max(0.01, 1 - Math.exp(-5.5 * t) * Math.cos(9 * t));
      p.lot.placer(p.i, p.q.x, p.q.y, p.q.z, p.q.rot, p.q.e * (0.4 + 0.6 * e), p.q.e * e);
      lots.add(p.lot);
      return t < 1;
    });
    for (const l of lots) l.publier();
    return true;
  }
}
