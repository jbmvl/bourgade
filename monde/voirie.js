/*
 * voirie — les rues dessinées, bâties par WorldPaint.
 *
 * Le moteur lit des tuiles OpenStreetMap ; on lui sert les rues du joueur comme
 * **une tuile** (`TuileDessinee`). Graphe, carrefours, giratoires, profil en
 * long, marquage, bordures et ponts viennent donc tels quels de `moteur/layers/`,
 * sans une ligne modifiée là-bas.
 */
import { RoadNetwork, createRoadMaterials } from '../moteur/layers/roadNetwork.js';
import { StreetLayer } from '../moteur/layers/streetLayer.js';
import { BridgeLayer } from '../moteur/layers/bridgeLayer.js';
import { defaultTheme } from '../moteur/themes/default.js';
import { couperPonts } from './trace.js';

/** Bordure et caniveau du moteur, en mètres. */
const BORDURE = defaultTheme.streets.gutterWidth + defaultTheme.streets.kerbWidth;

/**
 * Les voies du jeu. `classe` : la classe OpenMapTiles que lit le moteur ;
 * `trottoir` : du bord de la chaussée au pied des façades.
 */
export const VOIES = {
  rue: { nom: 'Rue', classe: 'minor', profil: 'minor', demi: 2.6, trottoir: BORDURE + 1.7, bordure: true },
  depart: { nom: 'Départementale', classe: 'secondary', profil: 'major', demi: 3.6, trottoir: BORDURE + 2, bordure: 'bati' },
  ruelle: { nom: 'Ruelle pavée', classe: 'service', profil: 'lane', demi: 1.8, trottoir: 0.5, bordure: false },
  chemin: { nom: 'Chemin', classe: 'track', profil: 'track', demi: 1.4, trottoir: 1.2, bordure: false },
  giratoire: { nom: 'Rond-point', classe: 'minor', profil: 'minor', demi: 2.6, trottoir: BORDURE + 1.7, bordure: true },
};
const PAR_PROFIL = { minor: 'rue', major: 'depart', lane: 'ruelle', track: 'chemin' };
export const voieDe = (segment) => VOIES[PAR_PROFIL[segment.profile]] ?? VOIES.rue;
export const RAYON_GIRATOIRE = 10;

const P = defaultTheme.roads.profiles;
const THEME = {
  ...defaultTheme,
  roads: {
    ...defaultTheme.roads,
    markingColor: '#f1ece0',
    profiles: {
      ...P,
      minor: { ...P.minor, width: 5.2, edgeLines: false, directionArrows: false, oneway: { width: 5.2 } },
      major: { ...P.major, width: 7.2, directionArrows: false },
      lane: { ...P.lane, surface: 'paves' },
      track: { ...P.track, width: 2.8 },
    },
    surfaces: {
      ...defaultTheme.roads.surfaces,
      asphalt: { base: '#77767a' },
      paves: { base: '#b3a48c' },
      dirt: { base: '#b59f78' },
    },
  },
  streets: {
    ...defaultTheme.streets,
    gutter: '#a7a49b',
    surfaces: [{ name: 'calcaire', kerb: '#c9c2b2' }],
  },
};

/** Une seule entité lue par le moteur : la voirie. */
class TuileDessinee {
  constructor(entites) { this.entites = entites; }
  forEachFeature(couche, _tuiles, visiter, filtre) {
    if (couche !== 'transportation') return;
    for (const e of this.entites) if (!filtre || filtre(e.properties)) visiter(e.geometry, e.properties);
  }
}

export class Voirie {
  constructor({ THREE, scene, terrain }) {
    this.terrain = terrain;
    this.materiaux = createRoadMaterials(THREE, THEME.roads);
    this.reseau = new RoadNetwork({ THREE, scene, bubble: terrain, materials: this.materiaux, theme: THEME });
    this.bordures = new StreetLayer({ THREE, scene, bubble: terrain, theme: THEME });
    this.ponts = new BridgeLayer({ THREE, scene, bubble: terrain, theme: THEME });
  }

  get index() { return this.reseau.index; }
  get aires() { return this.reseau.junctionAreas; }
  get troncons() { return this.reseau.roadSegments; }

  /** Rebâtit le réseau. Le terrain se terrasse au passage (`setRoadCut`). */
  reconstruire(routes) {
    const { terrain } = this;
    const eau = (x, z) => terrain.eauEn(x, z);
    const entites = [];
    for (const r of routes) {
      const voie = VOIES[r.type];
      for (const m of couperPonts(r.pts, eau)) {
        entites.push({
          geometry: { type: 'LineString', coordinates: m.pts.map(([x, z]) => { const g = terrain.frame.toLngLat(x, z); return [g.lng, g.lat]; }) },
          properties: { class: voie.classe, ...(m.pont && { brunnel: 'bridge', layer: 1 }), ...(r.type === 'giratoire' && { oneway: 1 }) },
        });
      }
    }
    this.reseau.rebuild(new TuileDessinee(entites), [], { x: 0, z: 0 });
  }

  /** Bordures et ouvrages : après le terrain, dont ils lisent la surface finale. */
  border(batiments) {
    const pres = (x, z) => batiments.some((b) => (b.x - x) ** 2 + (b.z - z) ** 2 < 32 * 32);
    const covers = (x, z) => {
      const h = this.index?.nearestWithin(x, z, 9);
      const regle = h ? voieDe(h.segment).bordure : false;
      return regle === 'bati' ? pres(x, z) : regle;
    };
    const contexte = { roadIndex: this.index, areas: this.aires };
    this.bordures.rebuild(this.troncons, { x: 0, z: 0 }, { ...contexte, urban: { any: true, covers } });
    this.ponts.rebuild(this.troncons, { x: 0, z: 0 }, contexte);
  }

  /**
   * La rue la plus proche et sa rive du côté du point : ce à quoi un bâtiment,
   * une voiture ou un lampadaire s'aligne.
   */
  rive(x, z, portee = 45, accepter = null) {
    const h = this.index?.nearestWithin(x, z, portee, accepter);
    if (!h) return null;
    const a = h.segment.path[h.row], b = h.segment.path[h.row + 1];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const tx = (b.x - a.x) / l, tz = (b.z - a.z) / l;
    return {
      segment: h.segment, s: a.distance + (b.distance - a.distance) * h.t,
      cote: -tz * (x - h.x) + tx * (z - h.z) >= 0 ? 1 : -1,
      x: h.x, z: h.z, tx, tz, distance: h.distance,
      demi: h.segment.halfWidth, voie: voieDe(h.segment), cotePlateforme: this.index.deckAt(h),
    };
  }

  /** Vrai si le point est sur une chaussée ou un carrefour, élargis de `marge`. */
  surChaussee(x, z, marge = 0) {
    if (this.index?.query(x, z, marge)) return true;
    return !!this.aires?.deckNear(x, z, Math.max(0.01, marge));
  }
}

/** Position et tangente à l'abscisse `s` d'un tronçon. */
export function pointSur(segment, s) {
  const { path } = segment;
  let i = 0;
  while (i < path.length - 2 && path[i + 1].distance < s) i++;
  const a = path[i], b = path[i + 1];
  const l = b.distance - a.distance || 1, t = (s - a.distance) / l;
  const tx = (b.x - a.x) / l, tz = (b.z - a.z) / l;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, tx, tz, rang: i, t: Math.min(1, Math.max(0, t)) };
}
