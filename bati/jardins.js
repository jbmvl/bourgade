/*
 * jardins — ce qui entoure les maisons et que personne n'a à poser : haies,
 * murets, allées, potager, linge qui sèche. Déduit de chaque parcelle, donc
 * jamais enregistré ; deux maillages pour toute la ville, la pierre et les haies.
 * Haies, murets, buissons, bacs et fil à linge sont ceux de WorldPaint.
 */
import { CATALOGUE, table } from './catalogue.js';
import { Macon, T, foncer } from './macon.js';
import { parcelle, versMonde } from './implantation.js';
import { randomStream as suite } from '../moteur/core/groundSeed.js';
import { PELOUSE } from '../monde/solPeint.js';
import { srgb } from '../moteur/core/color.js';
import { geometrieFeuillage, haie, muret } from '../decor/lineaires.js';
import { createFurnitureMaterial, FURNITURE_BUILDERS } from '../moteur/layers/furnitureKit.js';
import { appendBush } from '../moteur/layers/gardenLayer.js';
import { createFoliageBuffer, foliageView, pushFoliageTriangle } from '../moteur/layers/hedgeGeometry.js';

const GRAVIER = '#d9caa8', PAVE = '#cbbb9c', DALLE = '#d3c8b4', BITUME = '#918f8c';
/** Haie de jardin : celle du bocage, taillée plus bas. */
const TAILLE_HAIE = { heightM: [1, 1.5] };
/** Mur de clôture : le muret du moteur, monté à 1,6 m. */
const HAUSSE_MUR = 1.75;

/**
 * Dessine l'entourage d'un bâtiment dans `m`, ses haies dans `feuilles`, et rend
 * les aplats à peindre. `sol(x, z)` : cote du terrain relative au bâtiment, en
 * repère local ; `terrain` : pour les pièces du moteur, posées en repère du monde.
 */
export function amenager(m, feuilles, b, p, sol, terrain) {
  const t = CATALOGUE[b.type], r = suite(b.graine + 5), aplats = [];
  const { x0, x1, z0, z1 } = p, av = b.p / 2, ar = -b.p / 2;
  const aplat = (a, c, d, e, teinte, motif) => { if (c - a > 0.3 && e - d > 0.3) aplats.push({ x0: a, x1: c, z0: d, z1: e, teinte, motif }); };

  const auMonde = (x, z) => versMonde(b, x, z), cote = (x, z) => terrain.surfaceElevationAtLocal(x, z);
  const verser = (...t) => m.auMonde(() => m.tri(...t));
  const buisson = (x, z, r0) => {
    const q = auMonde(x, z), t0 = { positions: [], normals: [], colors: [] };
    appendBush(t0, { frame: terrain.frame, x: q.x, y: cote(q.x, q.z), z: q.z, radius: r0, height: r0 * 1.5, seed: b.graine });
    m.auMonde(() => m.piece(t0));
  };
  const poser = (nom, x, z, lacet = 0) => m.dans({ x, y: sol(x, z), z, lacet }, () => m.piece(FURNITURE_BUILDERS[nom]()));

  /** Clôture suivant le terrain, d'un point à l'autre, par tronçons. */
  const longer = (ax, az, bx, bz, genre) => {
    if (genre === 'haie' || genre === 'mur' || genre === 'muret') {
      const bouts = [auMonde(ax, az), auMonde(bx, bz)];
      if (Math.hypot(bx - ax, bz - az) < 0.6) return;
      if (genre === 'haie') haie(feuilles, terrain.frame, bouts, cote, TAILLE_HAIE);
      else muret(verser, terrain.frame, bouts, cote, genre === 'mur' ? HAUSSE_MUR : 1);
      return;
    }
    const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 2.2)), lacet = Math.atan2(-(bz - az), bx - ax);
    if (l < 0.6) return;
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n, x = ax + (bx - ax) * u, z = az + (bz - az) * u, y = sol(x, z), w = l / n + 0.04;
      m.box({ width: w, height: 0.95, depth: 0.28, x, y: y - 0.45, z, yaw: lacet, color: T.pierreOmbre });
      m.box({ width: w, height: 0.05, depth: 0.05, x, y: y + 1.45, z, yaw: lacet, color: T.fer });
      for (let i = 0; i < 6; i++) { const q = ((i + 0.5) / 6 - 0.5) * w; m.box({ width: 0.04, height: 1, depth: 0.04, x: x + Math.cos(lacet) * q, y: y + 0.5, z: z - Math.sin(lacet) * q, color: T.fer }); }
    }
  };

  const fond = p.fond, g = t.parcelle;
  const devant = t.retrait > 1;
  if (g === 'jardin' || g === 'cour' || g === 'parc') {
    aplat(x0, x1, z0, devant ? z1 : ar, PELOUSE);
    if (fond > 2.5) aplat(-b.l * 0.34, b.l * 0.34, ar - 2.4, ar, DALLE);
    if (devant) {
      const xp = g === 'parc' ? 0 : x1 - 2.6;
      if (g === 'cour') aplat(x0, x1, av - 0.5, z1, GRAVIER);
      else if (g === 'parc') { aplat(-2.6, 2.6, av, z1, GRAVIER); aplat(x0 + 1, x1 - 1, av, av + 3, GRAVIER); }
      else { aplat(xp - 1.5, xp + 1.5, av - 2.5, z1, GRAVIER); aplat(-1.8, xp, av, av + 1.2, DALLE); }
      // Façade sur rue, ouverte au droit de l'allée.
      const o = g === 'cour' ? [x1 - 5, x1 - 1.5] : [xp - 1.7, xp + 1.7];
      longer(x0, z1 - 0.3, o[0], z1 - 0.3, t.cloture); longer(o[1], z1 - 0.3, x1, z1 - 0.3, t.cloture);
      for (const x of o) m.box({ width: 0.42, height: 1.9, depth: 0.42, x, y: sol(x, z1 - 0.3) - 0.4, z: z1 - 0.3, color: T.pierre });
      longer(x0 + 0.2, z1 - 0.3, x0 + 0.2, av, t.cloture);
    }
    const clos = t.cloture === 'muret' ? 'mur' : t.cloture;
    if (fond > 1.5) {
      longer(x0 + 0.15, ar, x0 + 0.15, z0, clos); longer(x1 - 0.15, z0, x1 - 0.15, ar, clos);
      longer(x0, z0 + 0.2, x1, z0 + 0.2, clos);
    }
    if (fond > 7) {
      const xs = r() > 0.5 ? 1 : -1;
      if (g !== 'parc') {
        const px = xs * (b.l * 0.25), l = Math.min(3, b.l * 0.3);
        if (r() > 0.45) {
          aplat(px - l / 2, px + l / 2, z0 + 1, z0 + 3.8, '#8d6a49', 'sillons');
          for (let k = 0; k < 5; k++) buisson(px + (r() - 0.5) * l * 0.8, z0 + 1.4 + r() * 2, 0.18 + r() * 0.12);
        } else m.dans({ x: px, y: sol(px, z0 + 2.4), z: z0 + 2.4 }, () => cabane(m));
        if (r() > 0.68) poser('laundryLine', -xs * b.l * 0.2, ar - 4.8);
      }
      if (r() > 0.62) m.dans({ x: 0, y: sol(0, ar - 1.4), z: ar - 1.3 }, () => table(m, r() > 0.5 ? srgb('#d9a24a') : T.blanc));
    }
    for (let k = 0; k < (devant ? 6 : 3); k++) {
      const x = x0 + 0.9 + r() * (x1 - x0 - 5), z = devant && r() > 0.3 ? av + 0.7 + r() * 0.5 : z0 + 0.9;
      if (z < ar && fond < 3) continue;
      if (devant && z > av && r() > 0.75) poser('flowerPlanter', x, z); else buisson(x, z, 0.35 + r() * 0.35);
    }
  } else if (g === 'parvis') {
    aplat(x0, x1, z0, z1, PAVE, 'paves');
    for (const s of [-1, 1]) poser('flowerPlanter', s * (b.l / 2 - 0.6), av + 1.2);
  } else if (g === 'recreation') {
    aplat(x0, x1, z0, z1, '#c9b79a');
    if (fond > 8) aplat(x0 + 3, Math.min(x1 - 3, x0 + 19), z0 + 2, ar - 3, '#b98d6c', 'marelle');
    longer(x0, z1 - 0.2, -2.4, z1 - 0.2, 'grille'); longer(2.4, z1 - 0.2, x1, z1 - 0.2, 'grille');
    longer(x0, z0, x0, z1, 'grille'); longer(x1, z1, x1, z0, 'grille'); longer(x1, z0, x0, z0, 'grille');
  } else if (g === 'parking') {
    aplat(x0, x1, z0, z1, BITUME);
    aplat(b.l * 0.02, x1 - 0.5, av + 0.6, av + 6.1, BITUME, 'places');
    if (t.cloture) { longer(x0, z0, x0, z1 - 1, t.cloture); longer(x1, z1 - 1, x1, z0, t.cloture); longer(x1, z0, x0, z0, t.cloture); }
  }
  return aplats;
}

function cabane(m) {
  const bois = srgb('#9a7a56');
  m.murs({ l: 2.4, p: 1.9, h: 1.9, couleur: bois, socle: false });
  m.toit({ y: 1.9, l: 2.4, p: 1.9, pente: 0.6, couleur: T.ardoise, mur: bois, debord: 0.15 });
  m.dans({ z: 0.95 }, () => m.plaque(0, 0, 0.8, 1.7, 0, 0.05, foncer(bois, 0.7)));
}

export class Jardins {
  constructor({ THREE, scene, matiere }) {
    this.THREE = THREE;
    this.maillage = new THREE.Mesh(new THREE.BufferGeometry(), matiere);
    this.maillage.castShadow = this.maillage.receiveShadow = true;
    this.maillage.frustumCulled = false;
    this.haies = new THREE.Mesh(new THREE.BufferGeometry(), createFurnitureMaterial(THREE, { foliage: true }));
    this.haies.castShadow = this.haies.receiveShadow = true;
    this.haies.frustumCulled = false;
    scene.add(this.maillage, this.haies);
  }

  /**
   * Seuls les lots touchés par le changement se redessinent : poser une maison
   * au bout d'une ville de cent ne recoûte pas cent jardins.
   * @returns {Array} les parcelles à peindre au sol.
   */
  actualiser(batiments, terrain, lieu) {
    const avant = this._lots ?? new Map(), lots = (this._lots = new Map());
    for (const b of batiments) {
      const p = parcelle(b, lieu, batiments);
      if (!p) continue;
      const sol = (x, z) => { const q = versMonde(b, x, z); return terrain.surfaceElevationAtLocal(q.x, q.z) - b.y; };
      const cotes = [];
      for (const x of [p.x0, 0, p.x1]) for (let k = 0; k <= 4; k++) cotes.push(Math.round(sol(x, p.z0 + ((p.z1 - p.z0) * k) / 4) * 50));
      const cle = JSON.stringify([b.type, b.x, b.z, b.y, b.rot, b.l, b.p, b.graine, p, cotes]);
      let lot = avant.get(cle);
      if (!lot) {
        const m = new Macon(), feuilles = createFoliageBuffer();
        let aplats;
        m.dans({ x: b.x, y: b.y, z: b.z, lacet: b.rot }, () => { aplats = amenager(m, feuilles, b, p, sol, terrain); });
        lot = { sol: { x: b.x, z: b.z, rot: b.rot, aplats }, donnees: [m.positions, m.normals, m.colors, m.lueurs].map((d) => new Float32Array(d)), feuilles };
      }
      lots.set(cle, lot);
    }

    const { THREE } = this, liste = [...lots.values()], g = new THREE.BufferGeometry();
    ['position', 'normal', 'color', 'aLueur'].forEach((nom, i) => {
      const tout = new Float32Array(liste.reduce((n, l) => n + l.donnees[i].length, 0));
      let o = 0;
      for (const l of liste) { tout.set(l.donnees[i], o); o += l.donnees[i].length; }
      g.setAttribute(nom, new THREE.BufferAttribute(tout, i < 3 ? 3 : 1));
    });
    this.maillage.geometry.dispose();
    this.maillage.geometry = g;
    const pleines = liste.map((l) => foliageView(l.feuilles)).filter((v) => v.positions.length), tout = createFoliageBuffer();
    for (const { positions: p, colors: c } of pleines) {
      for (let i = 0; i < p.length; i += 9) pushFoliageTriangle(tout, p.subarray(i, i + 3), p.subarray(i + 3, i + 6), p.subarray(i + 6, i + 9), c[i], c[i + 1], c[i + 2]);
    }
    this.haies.geometry.dispose();
    this.haies.visible = pleines.length > 0;
    this.haies.geometry = pleines.length ? geometrieFeuillage(THREE, tout) : new THREE.BufferGeometry();
    this.maillage.visible = g.attributes.position.count > 0;
    return liste.map((l) => l.sol);
  }
}
