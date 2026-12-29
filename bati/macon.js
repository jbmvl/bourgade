/*
 * macon — l'assembleur des bâtiments, au-dessus du `Kit` de WorldPaint.
 *
 * Il ajoute deux choses à `Kit` : un repère courant (on construit une façade
 * dans son propre plan, x le long du mur, z vers la rue) et une part de lumière
 * pour les vitres.
 *
 * Une matière est une couleur, comme dans le moteur (`terrainMaterial.js`) : ce
 * qui doit se voir est un volume, jamais un motif dessiné par le shader.
 *
 * Repère d'un bâtiment : origine au sol au centre de l'emprise, +Z vers la rue.
 */
import { Kit } from '../moteur/models/kit.js';
import { srgb } from '../moteur/core/color.js';

/** Teintes communes à tous les bâtiments. */
export const T = Object.fromEntries(Object.entries({
  pierre: '#e6d9bb', pierreOmbre: '#c9b996', soubassement: '#b3a68b', blanc: '#f1ede2', verre: '#39424c', verreCiel: '#7f8d99',
  huisserie: '#efeadd', zinc: '#8f979c', fer: '#3b4046', brique: '#aa725c', bois: '#8a6a48', tuile: '#b5735a',
  ardoise: '#55606c', beton: '#c4bfb3', or: '#d9b04a', rouge: '#b3392f', vert: '#4d7a52', noir: '#2b2e33',
}).map(([k, v]) => [k, srgb(v)]));

/** Profondeur des murs sous le niveau du sol : une pente n'ouvre pas de jour. */
const ENTERRE = 3;
export const foncer = (c, f) => c.map((v) => v * f);

export class Macon extends Kit {
  constructor() {
    super();
    this.pile = [{ c: 1, s: 0, x: 0, y: 0, z: 0 }];
    this.lum = 0;
    this.lueurs = [];
    /** Textes à peindre : `{ texte, style, coins }`, coins dans le repère du bâtiment. */
    this.enseignes = [];
  }

  /** Construit dans un repère posé en (x, y, z) et tourné de `lacet`. */
  dans({ x = 0, y = 0, z = 0, lacet = 0 }, bloc) {
    const p = this.pile[this.pile.length - 1];
    const c = Math.cos(lacet), s = Math.sin(lacet);
    this.pile.push({ c: p.c * c - p.s * s, s: p.s * c + p.c * s, x: p.x + x * p.c + z * p.s, y: p.y + y, z: p.z - x * p.s + z * p.c });
    bloc(this);
    this.pile.pop();
    return this;
  }

  /** Construit en coordonnées du monde, hors du repère courant. */
  auMonde(bloc) {
    this.pile.push({ c: 1, s: 0, x: 0, y: 0, z: 0 });
    bloc(this);
    this.pile.pop();
    return this;
  }

  /** Pose une pièce du catalogue de WorldPaint (`Kit`) dans le repère courant. */
  piece(kit) {
    const lire = (source, i) => [source[i], source[i + 1], source[i + 2]];
    for (let i = 0; i < kit.positions.length; i += 9) this.tri(lire(kit.positions, i), lire(kit.positions, i + 3), lire(kit.positions, i + 6), lire(kit.colors, i));
    return this;
  }

  monde([x, y, z]) {
    const p = this.pile[this.pile.length - 1];
    return [x * p.c + z * p.s + p.x, y + p.y, -x * p.s + z * p.c + p.z];
  }

  tri(a, b, c, couleur) {
    const pts = [this.monde(a), this.monde(b), this.monde(c)];
    super.tri(...pts, couleur);
    this.lueurs.push(this.lum, this.lum, this.lum);
    return this;
  }

  decorate(THREE, geometrie) {
    geometrie.setAttribute('aLueur', new THREE.Float32BufferAttribute(this.lueurs, 1));
  }

  // --- Pièces plates, dans le plan d'une façade -------------------------------

  /** Relief plaqué au mur, sans face arrière. */
  plaque(x, y, l, h, z0, z1, couleur) {
    const a = x - l / 2, b = x + l / 2, c = y + h;
    this.quad([a, y, z1], [b, y, z1], [b, c, z1], [a, c, z1], couleur);
    this.quad([a, c, z1], [b, c, z1], [b, c, z0], [a, c, z0], couleur);
    this.quad([a, y, z0], [b, y, z0], [b, y, z1], [a, y, z1], couleur);
    this.quad([a, y, z0], [a, y, z1], [a, c, z1], [a, c, z0], couleur);
    this.quad([b, y, z1], [b, y, z0], [b, c, z0], [b, c, z1], couleur);
    return this;
  }

  aplat(x, y, l, h, z, couleur) {
    const a = x - l / 2, b = x + l / 2;
    return this.quad([a, y, z], [b, y, z], [b, y + h, z], [a, y + h, z], couleur);
  }

  vitre(x, y, l, h, z) {
    // Chaque vitre tire son propre numéro : le soir, elles ne s'allument pas toutes.
    this._vitres = (this._vitres ?? 0) + 1;
    this.lum = 0.05 + ((this._vitres * 0.618034) % 1) * 0.95;
    this.aplat(x, y, l, h, z, T.verre);
    // Le ciel dans le haut du carreau, comme sur les fenêtres du moteur.
    const n = this.colors.length - 18;
    for (const k of [2, 4, 5]) for (let c = 0; c < 3; c++) this.colors[n + k * 3 + c] = T.verreCiel[c];
    this.lum = 0;
    return this;
  }

  /** Fenêtre à la française : encadrement de pierre, deux vantaux, volets battants. */
  fenetre(x, y, l = 1.05, h = 1.65, { volet = null, cadre = T.pierre, huis = T.huisserie, traverses = 2, linteau = false } = {}) {
    if (cadre) this.plaque(x, y - 0.14, l + 0.34, h + 0.32, 0, 0.06, cadre);
    if (linteau) this.plaque(x, y + h + 0.18, l + 0.6, 0.16, 0, 0.16, cadre ?? T.pierre);
    this.plaque(x, y, l, h, 0, 0.09, huis);
    const jeu = 0.07, dl = l / 2 - jeu * 1.5, dh = (h - jeu * (traverses + 2)) / (traverses + 1);
    for (const s of [-1, 1]) {
      for (let k = 0; k <= traverses; k++) this.vitre(x + s * (dl / 2 + jeu / 2), y + jeu + k * (dh + jeu), dl, dh, 0.1);
    }
    this.plaque(x, y - 0.18, l + 0.4, 0.1, 0, 0.2, cadre ?? T.pierre);
    if (volet) {
      for (const s of [-1, 1]) {
        const vx = x + s * (l / 2 + 0.06 + l / 4);
        this.plaque(vx, y - 0.02, l / 2, h + 0.04, 0.03, 0.12, volet);
        for (const t of [0.18, 0.75]) this.aplat(vx, y + h * t, l / 2 - 0.06, 0.08, 0.135, foncer(volet, 0.72));
      }
    }
    return this;
  }

  /** Grande baie contemporaine, menuiserie fine et sombre. */
  baie(x, y, l, h, { huis = T.fer, vantaux = 2 } = {}) {
    this.plaque(x, y, l, h, 0, 0.06, huis);
    const w = l / vantaux;
    for (let k = 0; k < vantaux; k++) this.vitre(x - l / 2 + w * (k + 0.5), y + 0.07, w - 0.1, h - 0.14, 0.075);
    return this;
  }

  porte(x, l = 1.05, h = 2.2, { couleur = T.vert, cadre = T.pierre, imposte = true, perron = 1 } = {}) {
    if (cadre) this.plaque(x, 0, l + 0.44, h + (imposte ? 0.62 : 0.2), 0, 0.08, cadre);
    this.plaque(x, 0, l, h, 0, 0.12, couleur);
    for (const s of [-1, 1]) this.aplat(x + s * l * 0.23, 0.25, l * 0.32, h * 0.38, 0.13, foncer(couleur, 0.78));
    this.aplat(x, h * 0.55, l * 0.7, h * 0.33, 0.13, foncer(couleur, 0.82));
    this.aplat(x + l * 0.36, 1, 0.07, 0.07, 0.14, T.or);
    if (imposte) this.vitre(x, h + 0.06, l - 0.06, 0.34, 0.1);
    for (let k = 0; k < perron; k++) this.box({ width: l + 0.7 + k * 0.4, height: 0.14, depth: 0.42 + k * 0.32, x, y: -0.14 * k - 0.02, z: 0.2 + k * 0.16, color: T.pierreOmbre });
    return this;
  }

  /** Devanture : coffrage peint, vitrines, porte vitrée, store. */
  devanture(x, l, { couleur, texte = null, store = null, h = 2.95, encre = '#f7efdc', porte = 0.5 } = {}) {
    const sombre = foncer(couleur, 0.7);
    this.plaque(x, 0, l, h, 0, 0.16, couleur);
    this.plaque(x, h - 0.02, l + 0.24, 0.14, 0, 0.34, couleur);
    this.plaque(x, h - 0.68, l - 0.16, 0.52, 0.16, 0.2, sombre);
    const xp = x - l / 2 + l * porte, lp = 1.05;
    const pans = [[x - l / 2 + 0.2, xp - lp / 2 - 0.14], [xp + lp / 2 + 0.14, x + l / 2 - 0.2]];
    for (const [a, b] of pans) {
      if (b - a < 0.5) continue;
      this.plaque((a + b) / 2, 0.12, b - a, 0.42, 0.16, 0.2, sombre);
      const n = Math.max(1, Math.round((b - a) / 1.7)), w = (b - a) / n;
      for (let k = 0; k < n; k++) this.vitre(a + w * (k + 0.5), 0.6, w - 0.08, h - 1.42, 0.18);
    }
    this.plaque(xp, 0, lp, h - 0.8, 0.16, 0.2, sombre);
    this.vitre(xp, 0.5, lp - 0.26, h - 1.42, 0.21);
    if (texte) this.ecrire(texte, x, h - 0.65, Math.min(l - 0.3, texte.length * 0.34), 0.46, 0.215, encre);
    if (store) this.auvent(x, h - 0.72, l - 0.1, 1.25, store);
    return this;
  }

  /** Store de toile rayé, incliné vers la rue. */
  auvent(x, y, l, avancee, [c1, c2 = T.blanc]) {
    const n = Math.max(4, Math.round(l / 0.45)), w = l / n;
    for (let k = 0; k < n; k++) {
      const a = x - l / 2 + k * w, b = a + w, c = k % 2 ? c2 : c1;
      const bas = y - 0.42;
      this.quad([a, bas, avancee], [b, bas, avancee], [b, y, 0.18], [a, y, 0.18], c);
      this.quad([b, bas - 0.02, avancee], [a, bas - 0.02, avancee], [a, y - 0.02, 0.18], [b, y - 0.02, 0.18], foncer(c, 0.75));
      this.quad([a, bas - 0.2, avancee], [b, bas - 0.2, avancee], [b, bas, avancee], [a, bas, avancee], c);
    }
    return this;
  }

  ecrire(texte, x, y, l, h, z, encre = '#2b2e33', fonte = 'serif') {
    this.enseignes.push({ texte, encre, fonte, l, h, coins: [[x - l / 2, y, z], [x + l / 2, y, z], [x + l / 2, y + h, z], [x - l / 2, y + h, z]].map((p) => this.monde(p)) });
    return this;
  }

  // --- Volumes ----------------------------------------------------------------

  /** Les quatre murs d'un corps de bâtiment, soubassement et chaînes d'angle compris. */
  murs({ x = 0, z = 0, y = 0, l, p, h, couleur, socle = true, chaines = null, corniche = null }) {
    const a = l / 2, b = p / 2, bas = y > 0.1 ? y : -ENTERRE;
    return this.dans({ x, z }, () => {
      this.quad([-a, bas, b], [a, bas, b], [a, y + h, b], [-a, y + h, b], couleur);
      this.quad([a, bas, -b], [-a, bas, -b], [-a, y + h, -b], [a, y + h, -b], couleur);
      this.quad([a, bas, b], [a, bas, -b], [a, y + h, -b], [a, y + h, b], couleur);
      this.quad([-a, bas, -b], [-a, bas, b], [-a, y + h, b], [-a, y + h, -b], couleur);
      if (socle && y <= 0.1) this.ceinture(l, p, -ENTERRE, ENTERRE + 0.5, 0.05, T.soubassement);
      if (corniche) {
        this.ceinture(l, p, y + h - 0.34, 0.16, 0.1, corniche);
        this.ceinture(l, p, y + h - 0.18, 0.18, 0.22, corniche);
      }
      if (chaines) {
        for (const sx of [-1, 1]) {
          for (let k = 0, yy = y + 0.5; yy < y + h - 0.5; k++, yy += 0.42) {
            const w = k % 2 ? 0.62 : 0.4;
            for (const sz of [-1, 1]) {
              this.dans({ z: sz * b, lacet: sz > 0 ? 0 : Math.PI }, () => this.plaque(sx * (a - w / 2 + 0.04), yy, w, 0.4, -0.02, 0.05, chaines));
            }
          }
        }
      }
    });
  }

  /** Bandeau qui fait le tour d'un corps, en saillie de `s`. */
  ceinture(l, p, y, h, s, couleur) {
    for (const [lacet, w, d] of [[0, l, p], [Math.PI, l, p], [Math.PI / 2, p, l], [-Math.PI / 2, p, l]]) {
      this.dans({ x: Math.sin(lacet) * d / 2, z: Math.cos(lacet) * d / 2, lacet }, () => this.plaque(0, y, w + s * 2, h, -0.01, s, couleur));
    }
    return this;
  }

  /**
   * Toit posé à l'égout `y`. `forme` : `pignon` (faîtage sur `axe`), `croupe`,
   * `pavillon`, `mansart`, `plat`, `appentis`. Rend la hauteur du faîtage.
   */
  toit({ x = 0, z = 0, y, l, p, forme = 'pignon', axe = 'x', pente = 0.85, couleur, mur = null, debord = 0.35, rive = 0.12 }) {
    let faite = y;
    this.dans({ x, z, y, lacet: axe === 'z' ? Math.PI / 2 : 0 }, () => {
      const L = axe === 'z' ? p : l, D = axe === 'z' ? l : p;
      const e = 0.16;
      if (forme === 'plat') {
        this.ceinture(L, D, -0.02, 0.5, 0.1, couleur);
        this.quad([-L / 2, 0.12, D / 2], [L / 2, 0.12, D / 2], [L / 2, 0.12, -D / 2], [-L / 2, 0.12, -D / 2], T.beton);
        for (const s of [0, 1, 2, 3]) {
          const lacet = (s * Math.PI) / 2, w = s % 2 ? D : L, d = s % 2 ? L : D;
          this.dans({ x: -Math.sin(lacet) * d / 2, z: -Math.cos(lacet) * d / 2, lacet }, () => this.aplat(0, 0.1, w, 0.38, 0.01, foncer(couleur, 0.85)));
        }
        faite += 0.5;
        return;
      }
      const a = L / 2 + (forme === 'pignon' || forme === 'appentis' ? rive : debord), b = D / 2 + debord;
      if (forme === 'appentis') {
        const h = D * pente, bas = -debord * pente;
        this.quad([-a, bas + e, b], [a, bas + e, b], [a, h + e, -D / 2 - rive], [-a, h + e, -D / 2 - rive], couleur);
        this.quad([a, bas, b], [-a, bas, b], [-a, h, -D / 2 - rive], [a, h, -D / 2 - rive], foncer(couleur, 0.6));
        this.quad([-a, bas, b], [a, bas, b], [a, bas + e, b], [-a, bas + e, b], T.zinc);
        for (const s of [-1, 1]) this._rive([s * a, bas, b], [s * a, h, -D / 2 - rive], e, s, foncer(couleur, 0.75));
        if (mur) {
          this.tri([L / 2, 0, D / 2], [L / 2, 0, -D / 2], [L / 2, h, -D / 2], mur);
          this.tri([-L / 2, 0, -D / 2], [-L / 2, 0, D / 2], [-L / 2, h, -D / 2], mur);
          this.quad([L / 2, 0, -D / 2], [-L / 2, 0, -D / 2], [-L / 2, h, -D / 2], [L / 2, h, -D / 2], mur);
        }
        faite += h;
        return;
      }
      if (forme === 'mansart') {
        const h1 = 2.5, r1 = 0.75;
        const A = L / 2 + 0.12, B = D / 2 + 0.12;
        this._tronc(A, B, 0, A - r1, B - r1, h1, couleur);
        this.ceinture((A - r1) * 2, (B - r1) * 2, h1 - 0.08, 0.16, 0.08, T.zinc);
        const A2 = A - r1, B2 = B - r1, h2 = B2 * 0.42, f = Math.max(0, A2 - B2);
        this._croupe(A2, B2, h1, f, h1 + h2, couleur);
        faite += h1 + h2;
        return;
      }
      const h = (D / 2) * pente, bas = -debord * pente;
      if (forme === 'pignon') {
        for (const s of [1, -1]) this.quad([-s * a, bas + e, s * b], [s * a, bas + e, s * b], [s * a, h + e, 0], [-s * a, h + e, 0], couleur);
        for (const s of [1, -1]) {
          this.quad([s * a, bas, s * b], [-s * a, bas, s * b], [-s * a, h, 0], [s * a, h, 0], foncer(couleur, 0.6));
          this.quad([-s * a, bas, s * b], [s * a, bas, s * b], [s * a, bas + e, s * b], [-s * a, bas + e, s * b], T.zinc);
          for (const t of [1, -1]) this._rive([t * a, bas, s * b], [t * a, h, 0], e, t, foncer(couleur, 0.78));
        }
        this.box({ width: a * 2, height: 0.16, depth: 0.26, y: h + e - 0.06, color: foncer(couleur, 0.86) });
        if (mur) {
          this.tri([L / 2, 0, D / 2], [L / 2, 0, -D / 2], [L / 2, h, 0], mur);
          this.tri([-L / 2, 0, -D / 2], [-L / 2, 0, D / 2], [-L / 2, h, 0], mur);
        }
      } else {
        const f = forme === 'pavillon' ? 0 : Math.max(0, L / 2 - (D / 2) * 0.8);
        this._croupe(a, b, bas + e, f, h + e, couleur);
        this.quad([-a, bas, -b], [a, bas, -b], [a, bas, b], [-a, bas, b], foncer(couleur, 0.6));
        this.ceinture(a * 2, b * 2, bas, e, 0.01, T.zinc);
        if (f > 0) this.box({ width: f * 2, height: 0.16, depth: 0.26, y: h + e - 0.06, color: foncer(couleur, 0.86) });
      }
      faite += h;
    });
    return faite;
  }

  _rive(bas, haut, e, sens, couleur) {
    const h = (q) => [q[0], q[1] + e, q[2]];
    // Le sens dépend du pan et du bout : on oriente d'après la face voulue.
    const versDehors = (haut[2] - bas[2]) * sens < 0;
    if (versDehors) this.quad(bas, haut, h(haut), h(bas), couleur);
    else this.quad(haut, bas, h(bas), h(haut), couleur);
  }

  /** Tronc de pyramide : le brisis d'un comble à la Mansart. */
  _tronc(a, b, y0, a1, b1, y1, c) {
    this.quad([-a, y0, b], [a, y0, b], [a1, y1, b1], [-a1, y1, b1], c);
    this.quad([a, y0, -b], [-a, y0, -b], [-a1, y1, -b1], [a1, y1, -b1], c);
    this.quad([a, y0, b], [a, y0, -b], [a1, y1, -b1], [a1, y1, b1], c);
    this.quad([-a, y0, -b], [-a, y0, b], [-a1, y1, b1], [-a1, y1, -b1], c);
  }

  /** Quatre pans vers un faîtage de demi-longueur `f` (nulle : une pointe). */
  _croupe(a, b, y0, f, y1, c) {
    this.quad([-a, y0, b], [a, y0, b], [f, y1, 0], [-f, y1, 0], c);
    this.quad([a, y0, -b], [-a, y0, -b], [-f, y1, 0], [f, y1, 0], c);
    this.tri([a, y0, b], [a, y0, -b], [f, y1, 0], c);
    this.tri([-a, y0, -b], [-a, y0, b], [-f, y1, 0], c);
  }

  /** Souche de cheminée, mitrons compris ; `y` est le pied, sous la couverture. */
  cheminee(x, z, y, h, { couleur = T.brique, l = 0.9 } = {}) {
    this.box({ width: l, height: h, depth: 0.55, x, y, z, color: couleur });
    this.box({ width: l + 0.16, height: 0.14, depth: 0.7, x, y: y + h, z, color: T.pierreOmbre });
    for (const s of l > 0.7 ? [-1, 1] : [0]) this.cylinder({ radiusBottom: 0.13, radiusTop: 0.1, height: 0.35, radial: 6, x: x + s * l * 0.24, y: y + h + 0.14, z, color: T.tuile });
    return this;
  }

  /** Lucarne à fronton de pierre, face à la rue ; `z` est son plan de façade. */
  lucarne(x, y, z, { toit, l = 1.25, h = 1.55, cadre = T.pierre, fond = 2 } = {}) {
    return this.dans({ x, y, z }, () => {
      this.box({ width: l + 0.3, height: h + 0.2, depth: fond, z: -fond / 2, color: cadre });
      this.fenetre(0, 0.25, l - 0.4, h - 0.3, { cadre: null, traverses: 1 });
      this.toit({ y: h + 0.2, l: l + 0.3, p: fond, z: -fond / 2, axe: 'z', forme: 'pignon', pente: 1.05, couleur: toit, mur: cadre, debord: 0.14, rive: 0.1 });
    });
  }

  /** Tour ronde coiffée d'une poivrière. */
  tour(x, z, r, h, { mur, toit, cone = 1.9, y = -ENTERRE } = {}) {
    this.cylinder({ radiusBottom: r * 1.05, radiusTop: r, height: h - y, radial: 14, x, y, z, color: mur, cap: false });
    this.cylinder({ radiusBottom: r, radiusTop: r + 0.28, height: 0.5, radial: 14, x, y: h - 0.5, z, color: T.pierreOmbre, cap: false });
    this.cylinder({ radiusBottom: r + 0.42, radiusTop: 0, height: r * 2 * cone, radial: 14, x, y: h, z, color: toit });
    this.cylinder({ radiusBottom: 0.07, radiusTop: 0.02, height: 1.3, radial: 5, x, y: h + r * 2 * cone - 0.2, z, color: T.or });
    return this;
  }
}

/** Le programme commun à tout ce que le maçon bâtit. `uNuit` : 0 le jour, 1 la nuit. */
export function creerMatiereBatie(THREE) {
  const uNuit = { value: 0 };
  const materiau = new THREE.MeshLambertMaterial({ vertexColors: true });
  materiau.name = 'bourgade-bati';
  materiau.userData.uNuit = uNuit;
  materiau.onBeforeCompile = (s) => {
    s.uniforms.uNuit = uNuit;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLueur;\nvarying float vLueur;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLueur = aLueur;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNuit;\nvarying float vLueur;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vLueur > .01) totalEmissiveRadiance += step(.42, vLueur) * uNuit * mix(vec3(1., .62, .27), vec3(1., .8, .52), vLueur) * .95;`);
  };
  return materiau;
}
