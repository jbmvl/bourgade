/*
 * terrain — le sol de la maquette, et le contrat que WorldPaint attend de lui.
 *
 * Les couches du moteur (`RoadNetwork`, `StreetLayer`, `BridgeLayer`) lisent leur
 * sol par une `TerrainBubble`, liée aux tuiles et à l'observateur. Ce terrain
 * offre les mêmes noms (`frame`, `naturalElevationAtLocal`,
 * `surfaceElevationAtLocal`, `setRoadCut`…) sur un carré fixe et modifiable : ces
 * noms-là sont une interface, ils ne se traduisent pas.
 *
 * Trois états superposés : le naturel (jamais modifié, c'est lui que lit la
 * voirie), les assises des bâtiments, puis le terrassement des rues, qui l'emporte.
 * Les facettes viennent en dernier, là où rien n'est bâti ni aménagé.
 */
import { createLocalFrame } from '../moteur/core/tileMath.js';
import { cutBenchAt, ROAD_CUT_BLEND_M } from '../moteur/terrain/roadCut.js';
import { altitude, PAS, TAILLE } from './relief.js';
import { marche } from './bruit.js';
import { grain } from './grain.js';
import { projeter } from './trace.js';
import { pointInRing } from '../moteur/layers/furniturePlacement.js';

const N = TAILLE / PAS + 1;
const DEMI = TAILLE / 2;
/** Cote du dessous du socle. */
export const FOND = -11;
/** Au-dessus de tout sol : c'est de là que part la visée. */
const HAUT = 45;
/** Raccord d'une assise au terrain, en mètres. */
const RACCORD_ASSISE = 5;
/** Autour d'un bâtiment, le sol est entretenu : facettes nulles, puis pleines (mètres). */
const ENTRETENU = [12, 26];
/** Bosses du sol : côté d'une facette et hauteur, en mètres. */
const GRAIN_COTE = 5, GRAIN_HAUTEUR = 0.6;

/** Ombrage à plat là où le sol porte ses bosses, lissé ailleurs : la maille ne se lit pas sous une pelouse. */
function creerMatiereSol(THREE) {
  const m = new THREE.MeshLambertMaterial();
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFacette;\nvarying float vFacette;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFacette = aFacette;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFacette;')
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        normal = normalize(mix(normal, normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), vFacette));`);
  };
  return m;
}

export class Terrain {
  constructor({ THREE, scene, carte }) {
    this.THREE = THREE;
    this.scene = scene;
    // Montreuil-Bellay : le repère décide des pierres et teintes régionales du moteur.
    this.frame = createLocalFrame(-0.1527, 47.1322, 15);
    this.verticalScale = 1;
    this.cutBenchM = cutBenchAt(PAS);
    this.surfaceGeneration = 0;
    this.naturel = new Float32Array(N * N);
    this.sol = new Float32Array(N * N);
    this.bosses = new Float32Array(N * N);
    /** Part de facettes à chaque sommet, de 0 (sol lisse) à 1. */
    this.facettes = new Float32Array(N * N);
    this.assises = [];
    /** Sols du joueur, `{pts, plein, r}` : ils restent plans. */
    this.amenages = [];
    this._index = null;
    this._aires = null;

    const geo = (this.geometrie = new THREE.BufferGeometry());
    const positions = new Float32Array(N * N * 3);
    const uvs = new Float32Array(N * N * 2);
    const indices = new Uint32Array((N - 1) * (N - 1) * 6);
    for (let j = 0, k = 0; j < N; j++) {
      for (let i = 0; i < N; i++, k++) {
        positions[k * 3] = i * PAS - DEMI;
        positions[k * 3 + 2] = j * PAS - DEMI;
        uvs[k * 2] = i / (N - 1);
        uvs[k * 2 + 1] = 1 - j / (N - 1);
      }
    }
    for (let j = 0, k = 0; j < N - 1; j++) {
      for (let i = 0; i < N - 1; i++) {
        const a = j * N + i;
        indices.set([a, a + N, a + 1, a + 1, a + N, a + N + 1], k);
        k += 6;
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N * N * 3), 3));
    geo.setAttribute('aFacette', new THREE.BufferAttribute(this.facettes, 1));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));

    this.matiere = creerMatiereSol(THREE);
    this.maillage = new THREE.Mesh(geo, this.matiere);
    this.maillage.receiveShadow = true;
    this.maillage.castShadow = true;
    this.maillage.frustumCulled = false;
    scene.add(this.maillage);

    this._monterSocle();
    this._monterEau();
    this.charger(carte);
  }

  /** Repart d'un terrain vierge. */
  charger(carte) {
    this.carte = carte;
    for (let j = 0, k = 0; j < N; j++) {
      for (let i = 0; i < N; i++, k++) {
        const x = i * PAS - DEMI, z = j * PAS - DEMI;
        this.naturel[k] = altitude(x, z, carte);
        this.bosses[k] = grain((x + carte.graine % 97) / GRAIN_COTE, z / GRAIN_COTE) * GRAIN_HAUTEUR;
      }
    }
    this.assises = [];
    this.amenages = [];
    this._index = this._aires = this._tranchees = null;
    this.eau.visible = carte.riviere !== false;
    this.modeler();
  }

  // --- Le contrat des couches du moteur ---------------------------------------

  naturalElevationAtLocal(x, z) { return this._lire(this.naturel, x, z); }
  surfaceElevationAtLocal(x, z) { return this._lire(this.sol, x, z); }

  /** Appelé par `RoadNetwork` dès que ses plates-formes sont connues. */
  setRoadCut(index, aires) {
    this._index = index;
    this._aires = aires;
    this._tranchees = null;
    this.modeler();
  }

  // --- Lecture ----------------------------------------------------------------

  /** Lecture sur les triangles mêmes du rendu : un objet posé ne flotte pas. */
  _lire(cotes, x, z) {
    const u = Math.min(N - 1.001, Math.max(0, (x + DEMI) / PAS));
    const v = Math.min(N - 1.001, Math.max(0, (z + DEMI) / PAS));
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const k = j * N + i;
    const b = cotes[k + 1], c = cotes[k + N];
    if (fu + fv <= 1) return cotes[k] + (b - cotes[k]) * fu + (c - cotes[k]) * fv;
    const d = cotes[k + N + 1];
    return d + (c - d) * (1 - fu) + (b - d) * (1 - fv);
  }

  dedans(x, z, marge = 0) { return Math.abs(x) <= DEMI - marge && Math.abs(z) <= DEMI - marge; }

  /** Vrai si le terrain naturel est sous l'eau, `marge` en mètres d'altitude. */
  eauEn(x, z, marge = 0.35) { return this.eau.visible && this.naturalElevationAtLocal(x, z) < marge; }

  /** Premier point du sol sur un rayon, ou `null`. */
  viser(origine, direction) {
    const { x: dx, y: dy, z: dz } = direction;
    let t = Math.max(0, dy < -1e-4 ? (HAUT - origine.y) / dy : 0), avant = t;
    for (let n = 0; n < 900; n++) {
      const x = origine.x + dx * t, y = origine.y + dy * t, z = origine.z + dz * t;
      if (this.dedans(x, z) && y <= Math.max(0, this.surfaceElevationAtLocal(x, z))) {
        let bas = avant, haut = t;
        for (let i = 0; i < 12; i++) {
          const m = (bas + haut) / 2;
          const sous = origine.y + dy * m <= Math.max(0, this.surfaceElevationAtLocal(origine.x + dx * m, origine.z + dz * m));
          if (sous) haut = m; else bas = m;
        }
        return { x: origine.x + dx * haut, y: origine.y + dy * haut, z: origine.z + dz * haut };
      }
      if (y < FOND) return null;
      avant = t;
      t += 1;
    }
    return null;
  }

  // --- Modelé -----------------------------------------------------------------

  /** Recalcule le sol : naturel, assises, rues, puis facettes. */
  modeler() {
    const { naturel, sol, facettes } = this;
    sol.set(naturel);
    // Les berges restent franches : une bosse y ferait des flaques.
    for (let k = 0; k < sol.length; k++) facettes[k] = this.eau.visible ? marche(0.7, 1.8, naturel[k]) : 1;
    this._poserAssises();
    this._terrasser();
    this._aplanirSols();
    for (let k = 0; k < sol.length; k++) sol[k] += this.bosses[k] * facettes[k];

    const positions = this.geometrie.attributes.position.array;
    const normales = this.geometrie.attributes.normal.array;
    for (let k = 0; k < sol.length; k++) positions[k * 3 + 1] = sol[k];
    for (let j = 0, k = 0; j < N; j++) {
      for (let i = 0; i < N; i++, k++) {
        const gx = (sol[i ? k - 1 : k] - sol[i < N - 1 ? k + 1 : k]) / (i && i < N - 1 ? 2 * PAS : PAS);
        const gz = (sol[j ? k - N : k] - sol[j < N - 1 ? k + N : k]) / (j && j < N - 1 ? 2 * PAS : PAS);
        const l = 1 / Math.sqrt(gx * gx + 1 + gz * gz);
        normales[k * 3] = gx * l; normales[k * 3 + 1] = l; normales[k * 3 + 2] = gz * l;
      }
    }
    this.geometrie.attributes.position.needsUpdate = true;
    this.geometrie.attributes.normal.needsUpdate = true;
    this.geometrie.attributes.aFacette.needsUpdate = true;
    this.surfaceGeneration++;
    this._majSocle();
  }

  /** Chaque bâtiment aplanit son emprise ; deux assises voisines se partagent l'entre-deux. */
  _poserAssises() {
    if (!this.assises.length) return;
    const poids = new Float32Array(N * N), somme = new Float32Array(N * N), plein = new Float32Array(N * N);
    const [pres, loin] = ENTRETENU;
    for (const a of this.assises) {
      const c = Math.cos(a.rot), s = Math.sin(a.rot);
      const hw = a.w / 2 + 1, hd = a.d / 2 + 1;
      const r = Math.hypot(hw, hd) + ENTRETENU[1];
      const [i0, i1] = [a.x - r, a.x + r].map((v) => Math.min(N - 1, Math.max(0, Math.round((v + DEMI) / PAS))));
      const [j0, j1] = [a.z - r, a.z + r].map((v) => Math.min(N - 1, Math.max(0, Math.round((v + DEMI) / PAS))));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const dx = i * PAS - DEMI - a.x, dz = j * PAS - DEMI - a.z;
          const ex = Math.max(0, Math.abs(dx * c - dz * s) - hw), ez = Math.max(0, Math.abs(dx * s + dz * c) - hd);
          const k = j * N + i, ecart = Math.sqrt(ex * ex + ez * ez);
          if (ecart >= loin) continue;
          const p = 1 - marche(0, RACCORD_ASSISE, ecart);
          this.facettes[k] = Math.min(this.facettes[k], marche(pres, loin, ecart));
          if (p <= 0) continue;
          const p4 = p * p * p * p;
          poids[k] += p4; somme[k] += p4 * a.y; plein[k] = Math.max(plein[k], p);
        }
      }
    }
    for (let k = 0; k < poids.length; k++) {
      if (poids[k] > 0) this.sol[k] += (somme[k] / poids[k] - this.sol[k]) * plein[k];
    }
  }

  /**
   * Déblai et remblai des rues. Parmi les chaussées dont le fond plat couvre un
   * sommet, la plus basse gagne : sinon la corde du terrain passerait dessus.
   */
  _terrasser() {
    if (!this._index) return;
    // Le relevé ne dépend que des rues : poser une maison ne le refait pas.
    const { k: sommets, cote, p } = (this._tranchees ??= this._releverTranchees());
    for (let n = 0; n < sommets.length; n++) {
      const k = sommets[n];
      this.sol[k] += (cote[n] - this.sol[k]) * p[n];
      this.facettes[k] = Math.min(this.facettes[k], 1 - p[n]);
    }
  }

  _releverTranchees() {
    const index = this._index, sommets = [], cotes = [], poids = [];
    const fond = this.cutBenchM, portee = fond + ROAD_CUT_BLEND_M;
    for (let j = 0, k = 0; j < N; j++) {
      const z = j * PAS - DEMI;
      for (let i = 0; i < N; i++, k++) {
        const x = i * PAS - DEMI;
        const proche = index.query(x, z, portee);
        const dalle = this._aires?.deckNear(x, z, portee, undefined, fond);
        if (!proche && !dalle) continue;
        let cote = null, bord = Infinity;
        const retenir = (c, b) => {
          if (c == null || !Number.isFinite(c)) return;
          if (b <= fond && bord <= fond) cote = Math.min(cote, c);
          else if (b < bord) cote = c;
          bord = Math.min(bord, b);
        };
        if (dalle) retenir(dalle.deck, dalle.distance);
        if (proche) {
          if (proche.distance - proche.segment.halfWidth <= fond) {
            for (const h of index.queryAll(x, z, fond)) retenir(index.deckAt(h), h.distance - h.segment.halfWidth);
          } else retenir(index.deckAt(proche), proche.distance - proche.segment.halfWidth);
        }
        if (cote == null) continue;
        const p = 1 - marche(fond, portee, bord);
        sommets.push(k); cotes.push(cote); poids.push(p);
      }
    }
    return { k: Uint32Array.from(sommets), cote: Float64Array.from(cotes), p: Float64Array.from(poids) };
  }

  _aplanirSols() {
    for (const { pts, plein, r = 0 } of this.amenages) {
      const marge = r + 4, anneau = plein ? pts.map(([x, z]) => ({ x, z })) : null, xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
      const borne = (v) => Math.min(N - 1, Math.max(0, Math.round((v + DEMI) / PAS)));
      const i1 = borne(Math.max(...xs) + marge), j1 = borne(Math.max(...zs) + marge);
      for (let j = borne(Math.min(...zs) - marge); j <= j1; j++) {
        for (let i = borne(Math.min(...xs) - marge); i <= i1; i++) {
          const x = i * PAS - DEMI, z = j * PAS - DEMI, k = j * N + i;
          const p = anneau && pointInRing(anneau, x, z) ? 0 : marche(r + 1, marge, projeter(pts, x, z).d);
          this.facettes[k] = Math.min(this.facettes[k], p);
        }
      }
    }
  }

  // --- Socle et eau -----------------------------------------------------------

  /** Tranche de terre sous la maquette : c'est elle qui dit « objet posé sur une table ». */
  _monterSocle() {
    const { THREE } = this;
    const bord = [];
    for (let i = 0; i < N - 1; i++) bord.push(i);
    for (let j = 0; j < N - 1; j++) bord.push(j * N + N - 1);
    for (let i = N - 1; i > 0; i--) bord.push((N - 1) * N + i);
    for (let j = N - 1; j > 0; j--) bord.push(j * N);
    this._bord = bord;
    const n = bord.length, rangs = 4;
    const positions = new Float32Array(n * rangs * 3), couleurs = new Float32Array(n * rangs * 3);
    const indices = [];
    const teintes = ['#6f7f42', '#8a6d4c', '#a08259', '#6d553d'].map((h) => new THREE.Color(h));
    for (let b = 0; b < n; b++) {
      const k = bord[b], x = (k % N) * PAS - DEMI, z = Math.floor(k / N) * PAS - DEMI, s = (b + 1) % n;
      for (let r = 0; r < rangs; r++) {
        const o = (r * n + b) * 3;
        positions[o] = x; positions[o + 2] = z;
        teintes[r].toArray(couleurs, o);
        if (r < rangs - 1) {
          const a = r * n + b, d = r * n + s;
          indices.push(a, d, a + n, d, d + n, a + n);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(couleurs, 3));
    geo.setIndex(indices);
    this.socle = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }));
    this.socle.frustumCulled = false;
    this.scene.add(this.socle);
  }

  _majSocle() {
    const p = this.socle.geometry.attributes.position.array, n = this._bord.length;
    for (let b = 0; b < n; b++) {
      const y = this.sol[this._bord[b]];
      [y, y - 0.7, (y + FOND) / 2, FOND].forEach((h, r) => { p[(r * n + b) * 3 + 1] = h; });
    }
    this.socle.geometry.attributes.position.needsUpdate = true;
    const e = this.tranche.geometry.attributes.position.array;
    for (let b = 0; b < n; b++) {
      const y = this.sol[this._bord[b]];
      e[b * 3 + 1] = Math.max(0, y) - (y > 0 ? 0.8 : 0);
      e[(n + b) * 3 + 1] = Math.min(y, y > 0 ? y - 0.8 : y);
    }
    this.tranche.geometry.attributes.position.needsUpdate = true;
  }

  _monterEau() {
    const { THREE } = this;
    this.temps = { value: 0 };
    const matiere = new THREE.MeshPhongMaterial({ color: '#4f8791', transparent: true, opacity: 0.84, shininess: 60, specular: '#8fa9a6' });
    matiere.onBeforeCompile = (s) => {
      s.uniforms.uTemps = this.temps;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSol;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSol = position.xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSol;\nuniform float uTemps;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float onde = sin(vSol.x * .42 + uTemps * .5 + sin(vSol.y * .3) * 1.7) * sin(vSol.y * .9 - uTemps * .35 + sin(vSol.x * .11) * 2.);
          diffuseColor.rgb += smoothstep(.72, .98, onde) * .13;`);
    };
    const geo = new THREE.PlaneGeometry(TAILLE - 0.1, TAILLE - 0.1);
    geo.rotateX(-Math.PI / 2);
    this.eau = new THREE.Group();
    const surface = new THREE.Mesh(geo, matiere);
    surface.receiveShadow = true;
    // La tranche d'eau, visible là où la rivière sort du socle.
    const n = this._bord.length, indices = [];
    const positions = new Float32Array(n * 6);
    for (let b = 0; b < n; b++) {
      const k = this._bord[b], s = (b + 1) % n;
      for (const o of [b * 3, (n + b) * 3]) {
        positions[o] = (k % N) * PAS - DEMI;
        positions[o + 2] = Math.floor(k / N) * PAS - DEMI;
      }
      indices.push(b, s, b + n, s, s + n, b + n);
    }
    const bande = new THREE.BufferGeometry();
    bande.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    bande.setIndex(indices);
    this.tranche = new THREE.Mesh(bande, new THREE.MeshLambertMaterial({ color: '#3f6f78', flatShading: true, side: THREE.DoubleSide }));
    this.tranche.frustumCulled = false;
    this.eau.add(surface, this.tranche);
    this.scene.add(this.eau);
  }
}
