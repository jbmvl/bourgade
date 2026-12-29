/*
 * vie — quelques voitures et quelques passants, juste assez pour que la
 * maquette respire. Rien n'est simulé : chacun suit une rue, puis la suivante.
 */
import { Lot } from './lot.js';
import { OBJETS } from './modeles.js';
import { platformPositionAt } from '../moteur/layers/roadNetwork.js';
import { composeOutfits, createPersonBodyGeometry } from '../moteur/models/people.js';
import { createGlowGeometry, createGlowMaterial } from '../moteur/layers/furnitureKit.js';
import { defaultTheme } from '../moteur/themes/default.js';
import { pointSur, voieDe } from '../monde/voirie.js';
import { randomStream as suite } from '../moteur/core/groundSeed.js';

const TENUES = 5;
const TEINTES = OBJETS.voiture.teintes;

export class Vie {
  constructor({ THREE, scene, terrain, voirie }) {
    Object.assign(this, { terrain, voirie });
    const matiere = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.lotVoitures = new Lot({ THREE, scene, geometrie: OBJETS.voiture.modele().toGeometry(THREE, 'voiture'), matiere, teinte: true });
    this.lotPassants = composeOutfits(defaultTheme.life.people, TENUES).map((t) => new Lot({ THREE, scene, geometrie: createPersonBodyGeometry(THREE, t), matiere }));
    // Leur ombre serait figée dans une carte qu'on ne recalcule pas à chaque image.
    for (const l of [this.lotVoitures, ...this.lotPassants]) l.portee = false;
    this.phares = new Lot({ THREE, scene, geometrie: createGlowGeometry(THREE), matiere: createGlowMaterial(THREE, { color: [1, 0.9, 0.7] }), ombre: false });
    this.voitures = []; this.passants = [];
    this.active = true;
    this.hasard = suite(4242);
  }

  /** Le réseau ou la ville a changé : on redistribue les mobiles. */
  actualiser(batiments) {
    const { hasard: r } = this;
    const routes = this.voirie.troncons.filter((s) => longueurDe(s) > 14);
    const ouvertes = routes.filter((s) => s.profile !== 'track' && s.profile !== 'lane');
    const total = ouvertes.reduce((l, s) => l + longueurDe(s), 0);
    const nv = this.active && batiments.length > 2 ? Math.min(9, Math.floor(total / 110)) : 0;
    this.voitures = Array.from({ length: nv }, () => { const s = pris(ouvertes, r); return { segment: s, s: r() * longueurDe(s), sens: r() > 0.5 ? 1 : -1, v: 0, vmax: 6 + r() * 2.5, teinte: TEINTES[Math.floor(r() * TEINTES.length)], attente: 0 }; });
    this.lotVoitures.reserver(nv); this.phares.reserver(nv * 2);
    this.voitures.forEach((v, i) => this.lotVoitures.teindre(i, v.teinte));

    // Les passants naissent devant les maisons : pas de foule en rase campagne.
    const np = this.active ? Math.min(26, Math.floor(batiments.length * 1.1)) : 0;
    this.passants = [];
    for (let i = 0; i < np; i++) {
      const b = batiments[i % batiments.length], rive = this.voirie.rive(b.x, b.z, 30);
      if (!rive || longueurDe(rive.segment) < 14) continue;
      this.passants.push({ segment: rive.segment, s: rive.s, cote: rive.cote, sens: r() > 0.5 ? 1 : -1, v: 0.9 + r() * 0.5, tenue: i % TENUES, pas: r() * 6, ecart: 0.55 + r() * 0.8, pause: r() * 6 });
    }
    this.lotPassants.forEach((l, k) => l.reserver(this.passants.filter((p) => p.tenue === k).length));
    this.avancer(0);
  }

  _hauteur(x, z, tx, tz) { return platformPositionAt(this.voirie.reseau, x, z, { x: tx, z: tz }) ?? this.terrain.surfaceElevationAtLocal(x, z); }

  /** La rue qui continue au bout de celle-ci. */
  _suivante(v) {
    const p = v.segment.path[v.sens > 0 ? v.segment.path.length - 1 : 0], choix = [];
    for (const s of this.voirie.troncons) {
      if (s.profile === 'track' || s.profile === 'lane') continue;
      const a = s.path[0], b = s.path[s.path.length - 1];
      if (s !== v.segment) {
        if (Math.hypot(a.x - p.x, a.z - p.z) < 1.5) { choix.push({ s, d: 0, sens: 1 }); continue; }
        if (Math.hypot(b.x - p.x, b.z - p.z) < 1.5) { choix.push({ s, d: longueurDe(s), sens: -1 }); continue; }
        for (let i = 0; i < s.path.length - 1; i++) {
          const q = s.path[i], n = s.path[i + 1], l2 = (n.x - q.x) ** 2 + (n.z - q.z) ** 2 || 1;
          const t = Math.min(1, Math.max(0, ((p.x - q.x) * (n.x - q.x) + (p.z - q.z) * (n.z - q.z)) / l2));
          if (Math.hypot(q.x + (n.x - q.x) * t - p.x, q.z + (n.z - q.z) * t - p.z) < 1.5) { choix.push({ s, d: q.distance + (n.distance - q.distance) * t, sens: this.hasard() > 0.5 ? 1 : -1 }); break; }
        }
      }
    }
    return choix.length ? pris(choix, this.hasard) : null;
  }

  avancer(dt) {
    if (!this.voitures.length && !this.passants.length) return;
    dt = Math.min(dt, 0.1);
    this.voitures.forEach((v, i) => {
      // Ralentir derrière une voiture, et dans les virages serrés.
      let libre = 1;
      for (const o of this.voitures) {
        if (o === v || !o.pos || !v.pos) continue;
        const dx = o.pos.x - v.pos.x, dz = o.pos.z - v.pos.z, av = dx * v.pos.fx + dz * v.pos.fz;
        if (av > 0 && av < 11 && Math.abs(dx * v.pos.fz - dz * v.pos.fx) < 1.6 && (o.pos.fx * v.pos.fx + o.pos.fz * v.pos.fz) > 0) libre = Math.min(libre, Math.max(0, (av - 5.5) / 5.5));
      }
      v.v += (v.vmax * libre - v.v) * Math.min(1, dt * 1.6);
      v.s += v.v * v.sens * dt;
      const l = longueurDe(v.segment);
      if (v.s > l || v.s < 0) {
        const n = this._suivante(v);
        if (n) { v.segment = n.s; v.s = n.d; v.sens = n.sens; } else { v.sens *= -1; v.s = Math.min(l, Math.max(0, v.s)); }
      }
      const q = pointSur(v.segment, v.s), fx = q.tx * v.sens, fz = q.tz * v.sens;
      const d = v.segment.halfWidth * 0.46, x = q.x - fz * d, z = q.z + fx * d;
      // La caisse rattrape la voie : un carrefour se tourne, il ne se saute pas.
      const c = v.pos ??= { x, z, fx, fz, y: null }, k = dt ? 1 - Math.exp(-dt * 5) : 1;
      c.x += (x - c.x) * k; c.z += (z - c.z) * k; c.fx += (fx - c.fx) * k; c.fz += (fz - c.fz) * k;
      const y = this._hauteur(c.x, c.z, c.fx, c.fz);
      c.y = c.y == null ? y : c.y + (y - c.y) * Math.max(k, 0.3);
      this.lotVoitures.placer(i, c.x, c.y, c.z, Math.atan2(c.fx, c.fz), 1);
      const n = Math.hypot(c.fx, c.fz) || 1;
      for (const s of [0, 1]) this.phares.placer(i * 2 + s, c.x + (c.fx * 2.2 + c.fz * (s - 0.5) * 1.2) / n, c.y + 0.7, c.z + (c.fz * 2.2 - c.fx * (s - 0.5) * 1.2) / n, 0, 1.5);
    });
    this.lotVoitures.publier(); this.phares.publier();

    const rangs = new Array(TENUES).fill(0);
    for (const p of this.passants) {
      p.pause -= dt;
      if (p.pause < -14) p.pause = 2 + this.hasard() * 4;
      const marche = p.pause <= 0;
      if (marche) { p.s += p.v * p.sens * dt; p.pas += dt * 9; }
      const l = longueurDe(p.segment);
      if (p.s > l - 3 || p.s < 3) { p.sens = p.s < 3 ? 1 : -1; p.s = Math.min(Math.max(3, p.s), Math.max(3, l - 3)); }
      const q = pointSur(p.segment, p.s), e = (p.segment.halfWidth + 0.35 + Math.min(p.ecart, Math.max(0.1, voieDe(p.segment).trottoir - 0.7))) * p.cote;
      const x = q.x - q.tz * e, z = q.z + q.tx * e;
      const y = this.voirie.surChaussee(x, z, 0.1) ? this._hauteur(x, z, q.tx, q.tz) : this.terrain.surfaceElevationAtLocal(x, z);
      this.lotPassants[p.tenue].placer(rangs[p.tenue]++, x, y + (marche ? Math.abs(Math.sin(p.pas)) * 0.07 : 0), z, Math.atan2(q.tx * p.sens, q.tz * p.sens) + (marche ? 0 : p.cote * 1.2), 1.08);
    }
    for (const l of this.lotPassants) l.publier();
  }

  nuit(v) {
    this.phares.matiere.uniforms.uOpacity.value = v;
    if (this.phares.maillage) this.phares.maillage.visible = v > 0.02;
  }
}

const longueurDe = (s) => s.path[s.path.length - 1].distance;
const pris = (liste, r) => liste[Math.floor(r() * liste.length)];
