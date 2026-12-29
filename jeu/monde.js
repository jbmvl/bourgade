/*
 * monde — la ville à l'écran. Reçoit des données, met à jour les couches dans
 * le bon ordre, et ne refait que ce qui a changé.
 *
 * L'ordre compte : les rues lisent le terrain naturel, les bâtiments lisent les
 * rues, le terrain lit les deux, et tout ce qui est posé lit le terrain final.
 */
import { Terrain } from '../monde/terrain.js';
import { Voirie, voieDe } from '../monde/voirie.js';
import { SolPeint } from '../monde/solPeint.js';
import { Batiments } from '../bati/batiments.js';
import { Jardins } from '../bati/jardins.js';
import { CATALOGUE } from '../bati/catalogue.js';
import { reglerTrottoirs, versMonde } from '../bati/implantation.js';
import { Decor } from '../decor/decor.js';
import { Cultures } from '../decor/cultures.js';
import { Vie } from '../decor/vie.js';

reglerTrottoirs((segment) => voieDe(segment).trottoir);

export class Monde {
  constructor({ THREE, scene, carte }) {
    this.scene = scene;
    this.terrain = new Terrain({ THREE, scene, carte });
    this.voirie = new Voirie({ THREE, scene, terrain: this.terrain });
    this.voirie.voieDe = voieDe;
    this.peinture = new SolPeint({ THREE, terrain: this.terrain });
    this.batiments = new Batiments({ THREE, scene });
    this.jardins = new Jardins({ THREE, scene, matiere: this.batiments.matiere });
    this.decor = new Decor({ THREE, scene, terrain: this.terrain, voirie: this.voirie });
    this.cultures = new Cultures({ THREE, scene, terrain: this.terrain, voirie: this.voirie });
    this.vie = new Vie({ THREE, scene, terrain: this.terrain, voirie: this.voirie });
    this._cles = {};
    /** Ce que l'implantation a besoin de savoir du lieu. */
    this.lieu = {
      rive: (...a) => this.voirie.rive(...a),
      surChaussee: (...a) => this.voirie.surChaussee(...a),
      eauEn: (...a) => this.terrain.eauEn(...a),
      dedans: (...a) => this.terrain.dedans(...a),
    };
  }

  /** Cote du plancher : le trottoir pour une maison à l'alignement, le terrain adouci sinon. */
  coter(b) {
    const { terrain } = this, retrait = CATALOGUE[b.type].retrait;
    let bas = Infinity, somme = 0;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) {
      const q = versMonde(b, (i * b.l) / 2, (j * b.p) / 2), y = terrain.naturalElevationAtLocal(q.x, q.z);
      bas = Math.min(bas, y); somme += y / 5;
    }
    const naturel = Math.max(0.9, (somme + bas) / 2);
    const rive = b.libre ? null : this.voirie.rive(b.x, b.z, retrait + b.p + 14);
    if (!rive || rive.cotePlateforme == null) return naturel + 0.1;
    const rue = rive.cotePlateforme + 0.16;
    if (retrait < 3) return rue;
    return Math.min(rue + 1.4, Math.max(rue - 0.9, (naturel + rue) / 2)) + 0.08;
  }

  /**
   * @param {Object} ville `{carte, routes, batiments, arbres, objets, sols}`
   * @returns {boolean} vrai si quelque chose a changé
   */
  actualiser(ville, { animer = true } = {}) {
    const change = {};
    for (const s of ['carte', 'routes', 'batiments', 'arbres', 'objets', 'sols']) {
      const cle = JSON.stringify(ville[s]);
      change[s] = cle !== this._cles[s];
      this._cles[s] = cle;
    }
    if (!Object.values(change).some(Boolean)) return false;

    if (change.carte) { this.terrain.charger(ville.carte); this.peinture.semer(ville.carte); }
    const rues = change.carte || change.routes, bati = rues || change.batiments;
    if (bati || change.sols) this.terrain.amenages = ville.sols;
    if (bati) {
      this.terrain.assises = [];
      if (rues) this.voirie.reconstruire(ville.routes);
      this.places = ville.batiments.map((b) => ({ ...b, y: this.coter(b) }));
      this.terrain.assises = this.places.map((b) => ({ x: b.x, z: b.z, rot: b.rot, w: b.l, d: b.p, y: b.y - 0.1 }));
      this.terrain.modeler();
      this.voirie.border(this.places);
      this.batiments.actualiser(this.places, animer);
      this._parcelles = this.jardins.actualiser(this.places, this.terrain, this.lieu);
    }
    else if (change.sols) this.terrain.modeler();
    if (bati || change.sols) this.peinture.peindre({ sols: ville.sols, parcelles: this._parcelles, voirie: this.voirie, batiments: this.places });
    if (bati || change.arbres || change.objets || change.sols) this.decor.actualiser(ville, { animer });
    if (bati || change.sols) this.cultures.actualiser(ville.sols, this.places, { force: rues });
    if (bati) this.vie.actualiser(this.places);
    return true;
  }

  nuit(v) { this.batiments.nuit(v); this.decor.nuit(v); this.vie.nuit(v); }

  /** @returns {boolean} vrai si une ombre a bougé. */
  avancer(dt) {
    this.cultures.avancer(dt);
    this.terrain.temps.value += dt;
    this.vie.avancer(dt);
    const a = this.batiments.avancer(dt), b = this.decor.avancer(dt);
    return a || b;
  }
}
