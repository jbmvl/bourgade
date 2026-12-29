/*
 * cultures — les champs du joueur, cultivés par WorldPaint.
 *
 * Les tiges (blé, maïs, tournesol, colza) viennent de `CropLayer`, les rangs
 * (vigne, lavande, verger, serres) de `buildRows`. Les deux demandent au sol ce
 * qui pousse en un point : ici, la réponse est ce que le joueur a peint.
 */
import { defaultTheme } from '../moteur/themes/default.js';
import { CropLayer, CROP_BANDS, CROP_COVERAGE_GAIN, CROP_COVERAGE_RANGE, CROP_REBUILD_M, CROP_WIND_STRENGTH } from '../moteur/layers/cropLayer.js';
import { FurnitureLayer } from '../moteur/layers/furnitureLayer.js';
import { buildRows } from '../moteur/layers/furniture/parcels.js';
import { ROW_CROPS } from '../moteur/layers/furniturePlacement.js';
import { plantedTree } from '../moteur/layers/plantedTrees.js';
import { createFoliageBuffer, foliageView } from '../moteur/layers/hedgeGeometry.js';
import { createProfileBuffer } from '../moteur/layers/ribbonGeometry.js';
import { coloredProfileGeometrySteps } from '../moteur/layers/profileGeometry.js';
import { createFurnitureGreenhouseMaterial, createFurnitureMaterial, furnitureSpecsFor, FURNITURE_BUILDERS } from '../moteur/layers/furnitureKit.js';
import { CROP_ATLAS_COLS } from '../moteur/materials/proceduralTextures.js';
import { advanceFoliageWind, createFoliageMaterial } from '../moteur/materials/foliageMaterial.js';
import { installCoverTransition, paddedCoverBands } from '../moteur/materials/coverTransition.js';
import { finishGeneration } from '../moteur/core/generationSteps.js';
import { treePrototype } from '../moteur/models/treeKit.js';
import { versLocal } from '../bati/implantation.js';
import { SOLS } from '../monde/solPeint.js';
import { TAILLE } from '../monde/relief.js';
import { contourDe, dansForme } from '../monde/trace.js';
import { Lot } from './lot.js';

const { colors } = defaultTheme.furniture;
/** Une maison défriche son pourtour. */
const RECUL_BATI = 1.5;
/** Jusqu'où une maison remodèle le terrain d'un champ. */
const VOISINAGE_M = 25;

const emprises = new WeakMap();
/** Rectangle d'un sol peint : le semis interroge des dizaines de milliers de points. */
function empriseDe(s) {
  let e = emprises.get(s);
  if (!e) {
    const xs = s.pts.map((p) => p[0]), zs = s.pts.map((p) => p[1]), m = s.plein ? 0 : s.r;
    emprises.set(s, e = [Math.min(...xs) - m, Math.max(...xs) + m, Math.min(...zs) - m, Math.max(...zs) + m]);
  }
  return e;
}

/** Ce qui pousse en un point : le sol peint le plus haut l'emporte, un bâtiment défriche. */
export function cultureEn(sols, places, x, z) {
  for (let i = sols.length - 1; i >= 0; i--) {
    const e = empriseDe(sols[i]);
    if (x < e[0] || x > e[1] || z < e[2] || z > e[3] || !dansForme(sols[i], x, z)) continue;
    const culture = SOLS[sols[i].type]?.culture ?? null;
    if (!culture) return null;
    for (const b of places) {
      const q = versLocal(b, x, z);
      if (Math.abs(q.x) < b.l / 2 + RECUL_BATI && Math.abs(q.z) < b.p / 2 + RECUL_BATI) return null;
    }
    return culture;
  }
  return null;
}

/** Tiges au plus sur toute la maquette. */
const TIGES_MAX = 60000;
/** Pas du prolongement d'un rang jusqu'au bord de son champ, et sa longueur au plus. */
const PAS_BORD_M = 0.3, BORD_MAX_M = 6;

/**
 * `CropLayer`, semé au détail d'un bord à l'autre de la maquette : ses bandes
 * lointaines, faites pour un regard au ras du sol, s'éparpillent vues d'en haut.
 * Rien n'est donc à ressemer quand la caméra bouge.
 */
class Tiges extends CropLayer {
  constructor(options) {
    super({ ...options, count: TIGES_MAX });
    const { THREE } = options;
    this._bands = [{ ...CROP_BANDS[0], to: TAILLE * 0.72, fadeOut: 0 }];
    this._ringBands = paddedCoverBands(this._bands, CROP_REBUILD_M);
    // Même matière sans la bosse du sol : le terrain de Bourgade la porte déjà dans ses cotes.
    this.material.dispose();
    this.material = this.mesh.material = createFoliageMaterial({
      THREE, map: this.texture, wind: true, windStrength: CROP_WIND_STRENGTH, atlas: true, tiles: CROP_ATLAS_COLS,
      coverage: true, coverageRange: CROP_COVERAGE_RANGE, coverageGain: CROP_COVERAGE_GAIN, cacheKey: 'bourgade-cultures',
    });
    installCoverTransition(this.material, THREE);
  }
}

/** Prolonge un rang, sondé au pas lâche du moteur, jusqu'à la vraie limite de son champ. */
function jusquAuBord(path, cropAt) {
  const n = path.length, culture = cropAt(path[n >> 1].x, path[n >> 1].z);
  const bout = (a, b) => {
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, dx = (b.x - a.x) / l, dz = (b.z - a.z) / l;
    let d = 0;
    while (d < BORD_MAX_M && cropAt(b.x + dx * (d + PAS_BORD_M), b.z + dz * (d + PAS_BORD_M)) === culture) d += PAS_BORD_M;
    return d ? [{ x: b.x + dx * d, z: b.z + dz * d }] : [];
  };
  const long = [...bout(path[1], path[0]), ...path, ...bout(path[n - 2], path[n - 1])];
  let distance = 0;
  return long.map((p, i) => ({ x: p.x, z: p.z, distance: (distance += i ? Math.hypot(p.x - long[i - 1].x, p.z - long[i - 1].z) : 0) }));
}

export class Cultures {
  constructor({ THREE, scene, terrain, voirie }) {
    Object.assign(this, { THREE, scene, terrain, voirie, sols: [], places: [], semees: false });
    this.tiges = new Tiges({
      THREE, scene, bubble: terrain, roads: voirie,
      groundClass: { cropReady: true, cropLookAt: (x, z) => cultureEn(this.sols, this.places, x, z) },
    });
    this.rangs = {};
    for (const [genre, foliage] of [['vineRow', true], ['lavenderRow', false]]) {
      const m = this.rangs[genre] = new THREE.Mesh(new THREE.BufferGeometry(), createFurnitureMaterial(THREE, { foliage }));
      m.castShadow = m.receiveShadow = true;
      m.visible = false;
      scene.add(m);
    }
    this.arbres = new Map();
    this.feuillage = createFoliageMaterial({ THREE, map: null, uprightNormals: true, cacheKey: 'bourgade-vergers' });
    const lot = (nom, matiere) => new Lot({ THREE, scene, geometrie: FURNITURE_BUILDERS[nom](colors, defaultTheme.furniture).toGeometry(THREE, nom), matiere });
    this.pieces = { vineStock: lot('vineStock', createFurnitureMaterial(THREE)), greenhouse: lot('greenhouse', createFurnitureGreenhouseMaterial(THREE)) };
  }

  /** Ne ressème que si un sol, une rue (`force`) ou une maison voisine d'un champ a changé. */
  actualiser(sols, places, { force = false } = {}) {
    const champs = sols.filter((s) => SOLS[s.type]?.culture).map(empriseDe);
    const voisines = places.filter((b) => champs.some((e) => b.x > e[0] - VOISINAGE_M && b.x < e[1] + VOISINAGE_M && b.z > e[2] - VOISINAGE_M && b.z < e[3] + VOISINAGE_M));
    const cle = JSON.stringify([sols, voisines.map((b) => [b.x, b.z, b.rot, b.l, b.p, b.y])]);
    if (!force && cle === this._cle) return;
    this._cle = cle;
    Object.assign(this, { sols, places: voisines });
    this.semees = sols.some((s) => defaultTheme.crops[SOLS[s.type]?.culture]);
    this.tiges.mesh.visible = this.semees;
    if (this.semees) this.tiges.update(0, 0, { force: true });
    this._planter();
  }

  /** Rangs de chaque parcelle, posés par le moteur sur une couche réduite à ce qu'il en lit. */
  _planter() {
    const { THREE, terrain } = this;
    const cropAt = (x, z) => { const c = cultureEn(this.sols, this.places, x, z); return c === 'greenhouse' ? 'plough' : c ?? 'autre'; };
    const couche = Object.assign(Object.create(FurnitureLayer.prototype), {
      bubble: terrain, theme: defaultTheme, specs: furnitureSpecsFor(colors), region: null, snowBuries: null,
      counts: { rows: 0, vineRows: 0 }, _infraIndex: this.voirie.index,
      // Hors culture, une réponse étrangère : le rang s'y arrête comme au champ voisin.
      groundClass: { cropAt },
      _clipOffRoad: (path, options) => FurnitureLayer.prototype._clipOffRoad.call(couche, jusquAuBord(path, cropAt), options),
    });
    const contexte = {
      buffers: { vineRow: createFoliageBuffer(), lavenderRow: createProfileBuffer() },
      placements: new Map([['vineStock', []], ['greenhouse', []]]),
      orchardTrees: [], sampleElevation: (x, z) => terrain.surfaceElevationAtLocal(x, z),
    };
    for (const s of this.sols) {
      const culture = SOLS[s.type]?.culture;
      if (!ROW_CROPS.has(culture)) continue;
      const anneau = contourDe(s), n = anneau.length;
      const centre = { x: anneau.reduce((t, p) => t + p.x, 0) / n, z: anneau.reduce((t, p) => t + p.z, 0) / n };
      buildRows(couche, contexte, anneau, centre, culture, centre);
    }
    for (const [genre, maillage] of Object.entries(this.rangs)) {
      const tampon = genre === 'vineRow' ? foliageView(contexte.buffers[genre]) : contexte.buffers[genre];
      maillage.geometry.dispose();
      maillage.visible = tampon.positions.length > 0;
      maillage.geometry = maillage.visible ? finishGeneration(coloredProfileGeometrySteps(THREE, tampon, { flat: true })) : new THREE.BufferGeometry();
    }
    // `buildRows` donne l'angle du rang depuis x ; la serre du catalogue est couchée le long de z.
    for (const [nom, lot] of Object.entries(this.pieces)) {
      const liste = contexte.placements.get(nom);
      lot.reserver(liste.length);
      liste.forEach((p, i) => lot.placer(i, p.x, p.y, p.z, nom === 'greenhouse' ? Math.PI / 2 - p.yaw : p.yaw, p.scale, p.scale, p.scaleZ ?? p.scale));
      lot.publier();
    }
    this._planterVergers(contexte.orchardTrees);
  }

  _planterVergers(candidats) {
    const { THREE, terrain, scene } = this, parVariante = new Map();
    for (const c of candidats) {
      if (cultureEn(this.sols, this.places, c.x, c.z) !== 'orchard') continue;
      const a = plantedTree(terrain.frame, { ...c, y: terrain.surfaceElevationAtLocal(c.x, c.z) - 0.08 }, defaultTheme.trees);
      if (a) parVariante.set(a.variant, [...(parVariante.get(a.variant) ?? []), a]);
    }
    for (const v of parVariante.keys()) if (!this.arbres.has(v)) {
      this.arbres.set(v, new Lot({ THREE, scene, geometrie: treePrototype(defaultTheme.trees.variants[v], 0).toGeometry(THREE, 'verger'), matiere: this.feuillage, teinte: true }));
    }
    for (const [v, lot] of this.arbres) {
      const liste = parVariante.get(v) ?? [];
      lot.reserver(liste.length);
      liste.forEach((a, i) => { const l = a.height * a.aspect; lot.placer(i, a.x, a.y, a.z, a.rotation, l, a.height); lot.maillage.setColorAt(i, lot._c.setRGB(...a.color)); });
      lot.publier();
    }
  }

  avancer(dt) {
    advanceFoliageWind(this.rangs.vineRow.material, dt);
    if (!this.semees) return;
    this.tiges.advance(dt);
  }
}
