/*
 * solPeint — tout ce qui se dessine à plat sur le terrain : herbe, berges,
 * trottoirs, cours, places, cultures. Une seule image drapée sur la maquette,
 * donc aucun problème de surfaces superposées, quel que soit le relief.
 *
 * Des aplats, aux albédos de WorldPaint : seuls restent les dessins qui disent un
 * usage (places de parking, rangs du potager, marelle).
 */
import { TAILLE } from './relief.js';
import { bruit } from './bruit.js';
import { SURFACE_LOOK, defaultTheme } from '../moteur/themes/default.js';

const COTE = 2048;
const E = COTE / TAILLE;
/** Un albédo du moteur (linéaire) en couleur CSS. */
const css = (albedo) => `#${albedo.map((v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0')).join('')}`;
const octets = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const PRE = css(SURFACE_LOOK.grass.albedo), SABLE = '#b9a67c', VASE = '#5f6148';
/** Le sol entretenu des lotissements : jardins, pelouses, terre-pleins. */
export const PELOUSE = css(SURFACE_LOOK.settled.albedo);
const { cropAlbedo, cropNear } = defaultTheme.terrain;
/** Un champ de WorldPaint : sa culture (`CROP_KINDS`, ou la serre) et la couleur de son sol. */
const champ = (nom, culture, albedo = cropAlbedo[culture]) => ({ nom, culture, teinte: css(albedo) });
const px = (v) => (v + TAILLE / 2) * E;

/** Sols que le joueur peint. `culture` : ce que `decor/cultures.js` y fait pousser. */
export const SOLS = {
  place: { nom: 'Place pavée', teinte: '#cdbd9e' },
  gravier: { nom: 'Gravier', teinte: '#d8c8a4' },
  parc: { nom: 'Pelouse', teinte: PELOUSE },
  parking: { nom: 'Parking', teinte: '#8d8b89', motif: 'places' },
  labour: { nom: 'Potager', teinte: css(cropAlbedo.plough), motif: 'sillons', sillon: PELOUSE },
  ble: champ('Blé', 'wheat'),
  mais: champ('Maïs', 'maize'),
  tournesol: champ('Tournesol', 'sunflower'),
  colza: champ('Colza', 'rapeseed'),
  lavande: champ('Lavande', 'lavender'),
  // Ses rangs sont toujours posés : le sol est l'inter-rang, pas la vigne vue de loin.
  vigne: champ('Vigne', 'vineyard', cropNear.albedo.vineyard),
  verger: champ('Verger', 'orchard'),
  serres: champ('Serres', 'greenhouse', cropAlbedo.plough),
  riz: champ('Rizière', 'rice'),
  terre: champ('Terre labourée', 'plough'),
  levee: champ('Jeune blé', 'wheatSprouts'),
  chaume: champ('Chaume', 'wheatStubble'),
  tiges: champ('Tournesol fauché', 'sunflowerResidue'),
  couvert: champ('Couvert végétal', 'coverCrop'),
};
const TROTTOIR = '#cfc4ae', TROTTOIR_BORD = '#b8ab92';

export class SolPeint {
  constructor({ THREE, terrain }) {
    this.terrain = terrain;
    this.toile = document.createElement('canvas');
    this.toile.width = this.toile.height = COTE;
    this.g = this.toile.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.toile);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    terrain.matiere.map = this.texture;
    this._base = document.createElement('canvas');
    this._base.width = this._base.height = 1024;
  }

  /** L'herbe et les berges : dépend du seul terrain, calculée une fois par carte. */
  semer(carte) {
    const n = this._base.width, g = this._base.getContext('2d'), image = g.createImageData(n, n), d = image.data;
    const pre = octets(PRE), pelouse = octets(PELOUSE), sable = octets(SABLE), vase = octets(VASE);
    for (let j = 0, k = 0; j < n; j++) {
      for (let i = 0; i < n; i++, k += 4) {
        const x = (i / n - 0.5) * TAILLE, z = (j / n - 0.5) * TAILLE;
        // La variation large du moteur, seule nuance d'un sol en aplat.
        const t = bruit(x / 90, z / 90, carte.graine + 11);
        let c = pre.map((v, q) => v + (pelouse[q] - v) * (0.25 + t * 0.6));
        if (carte.riviere !== false) {
          const y = this.terrain.naturalElevationAtLocal(x, z);
          if (y < 0.75) c = sable;
          if (y < -0.3) c = vase;
        }
        d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255;
      }
    }
    g.putImageData(image, 0, 0);
  }

  /**
   * Repeint tout, du fond vers le dessus.
   * @param {{sols:Array, parcelles:Array, voirie:Object}} contenu `parcelles` :
   *        `[{x, z, rot, aplats: [{x0, x1, z0, z1, teinte, motif?}]}]`
   */
  peindre({ sols, parcelles, voirie, batiments }) {
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(this._base, 0, 0, COTE, COTE);
    g.lineJoin = g.lineCap = 'round';

    for (const s of sols) this._sol(s);

    for (const p of parcelles) {
      g.save();
      g.translate(px(p.x), px(p.z));
      g.rotate(-p.rot);
      g.scale(E, E);
      for (const a of p.aplats) {
        g.fillStyle = a.teinte;
        g.beginPath(); g.roundRect(a.x0, a.z0, a.x1 - a.x0, a.z1 - a.z0, a.rayon ?? 0.3); g.fill();
        if (a.motif) {
          g.save(); g.clip();
          this._motif(a.motif, a, a);
          g.restore();
        }
      }
      g.restore();
    }

    this._trottoirs(voirie, batiments);
    this.texture.needsUpdate = true;
  }

  _chemin(pts, ferme = false) {
    const g = this.g;
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(px(p.x ?? p[0]), px(p.z ?? p[1])) : g.moveTo(px(p.x ?? p[0]), px(p.z ?? p[1]))));
    if (ferme) g.closePath();
  }

  _sol(s) {
    const g = this.g, t = SOLS[s.type];
    if (!t) return;
    g.save();
    this._chemin(s.pts, s.plein);
    g.fillStyle = g.strokeStyle = t.teinte;
    g.lineWidth = (s.plein ? 1.2 : s.r * 2) * E;
    if (s.plein) g.fill();
    g.stroke();
    // Le motif reste dans la forme : on la rejoue en découpe quand elle est fermée.
    if (s.plein && t.motif) {
      this._chemin(s.pts, true); g.clip();
      const xs = s.pts.map((p) => p[0]), zs = s.pts.map((p) => p[1]);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
      const r = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) / 2 + 2;
      g.translate(px(cx), px(cz)); g.rotate(-(s.rot ?? 0)); g.scale(E, E);
      this._motif(t.motif, { x0: -r, x1: r, z0: -r, z1: r }, t);
    }
    g.restore();
  }

  /** Motifs en mètres, dans le repère courant. */
  _motif(motif, { x0, x1, z0, z1 }, { sillon = PELOUSE } = {}) {
    const g = this.g;
    if (motif === 'sillons') {
      g.fillStyle = sillon;
      for (let x = x0; x < x1; x += 1.3) g.fillRect(x, z0, 0.6, z1 - z0);
    } else if (motif === 'places') {
      g.strokeStyle = 'rgba(245,240,228,.9)'; g.lineWidth = 0.14;
      for (let z = z0 + 1.5; z < z1 - 3; z += 11) for (let x = x0 + 0.6; x < x1; x += 2.6) { g.beginPath(); g.moveTo(x, z); g.lineTo(x, z + 5); g.stroke(); }
    } else if (motif === 'marelle') {
      g.strokeStyle = '#f3efe4'; g.lineWidth = 0.12;
      g.strokeRect(x0 + 1.5, z0 + 1.5, x1 - x0 - 3, z1 - z0 - 3);
      g.beginPath(); g.arc((x0 + x1) / 2, (z0 + z1) / 2, 2, 0, 7); g.moveTo((x0 + x1) / 2, z0 + 1.5); g.lineTo((x0 + x1) / 2, z1 - 1.5); g.stroke();
    }
  }

  _trottoirs(voirie, batiments) {
    const g = this.g, aires = voirie.aires?.areas ?? [];
    const passe = (accepter, teinte, plus) => {
      g.strokeStyle = g.fillStyle = teinte;
      for (const s of voirie.troncons) {
        const v = voirie.voieDe(s);
        if (!accepter(v)) continue;
        this._chemin(s.path);
        g.lineWidth = 2 * (s.halfWidth + v.trottoir + plus) * E;
        g.stroke();
      }
    };
    const rue = (v) => v.bordure === true, route = (v) => v.bordure === 'bati', autre = (v) => !v.bordure;
    passe(autre, 'rgba(178,158,112,.55)', 0.2);
    passe(route, 'rgba(186,172,130,.8)', 0);
    // En traversée de bourg, la départementale gagne ses trottoirs.
    const bourg = voirie.troncons.filter((s) => route(voirie.voieDe(s))).flatMap((s) => {
      const bouts = [];
      for (let i = 1; i < s.path.length; i++) {
        const a = s.path[i - 1], b = s.path[i], x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
        if (!batiments.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < 19 * 19)) continue;
        const d = bouts[bouts.length - 1];
        if (d && d[d.length - 1] === a) d.push(b); else bouts.push([a, b]);
      }
      return bouts.map((pts) => ({ pts, l: s.halfWidth + voirie.voieDe(s).trottoir }));
    });
    for (const [teinte, plus] of [[TROTTOIR_BORD, 0.12], [TROTTOIR, 0]]) for (const b of bourg) {
      this._chemin(b.pts); g.strokeStyle = teinte; g.lineWidth = 2 * (b.l + plus) * E; g.stroke();
    }
    passe(rue, TROTTOIR_BORD, 0.12);
    passe(rue, TROTTOIR, 0);
    // Les carrefours débordent des axes : leur contour porte le même trottoir.
    for (const a of aires) {
      if (!a.outline?.length) continue;
      this._chemin(a.outline, true);
      g.strokeStyle = g.fillStyle = TROTTOIR;
      g.lineWidth = 2 * 2.1 * E;
      g.stroke(); g.fill();
    }
    // Le terre-plein d'un giratoire redevient un jardin.
    for (const a of aires) for (const trou of a.holes ?? []) {
      const pts = trou.outline ?? trou;
      if (!Array.isArray(pts) || pts.length < 6) continue;
      this._chemin(pts, true);
      g.fillStyle = PELOUSE; g.fill();
    }
  }
}
