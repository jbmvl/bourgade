/*
 * interface — une barre d'outils, une palette, un panneau de retouche. Tout le
 * reste de l'écran est à la ville. Aucune règle du jeu ici : seulement des
 * boutons qui appellent `jeu`.
 */
import { ICONES } from './icones.js';
import { Vignettes } from './vignettes.js';
import { HEURES } from './scene.js';
import { CATALOGUE, FACADES, GROUPES, TOITS, VOLETS } from '../bati/catalogue.js';
import { ESSENCES, OBJETS } from '../decor/modeles.js';
import { SOLS } from '../monde/solPeint.js';
import { VOIES } from '../monde/voirie.js';
import { exemple } from './exemple.js';

const OUTILS = [['main', 'Regarder'], ['route', 'Tracer'], ['batir', 'Bâtir'], ['planter', 'Planter'], ['decor', 'Décorer'], ['sol', 'Sols'], ['gomme', 'Gommer']];

function el(balise, attributs = {}, ...enfants) {
  const e = document.createElement(balise);
  for (const [k, v] of Object.entries(attributs)) {
    if (k === 'html') e.innerHTML = v; // Réservé aux icônes du jeu, jamais à un texte saisi.
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  e.append(...enfants.filter((x) => x != null));
  return e;
}
const icone = (nom) => el('span', { class: 'icone', html: ICONES[nom] });

export class Interface {
  constructor({ jeu, racine }) {
    Object.assign(this, { jeu, racine });
    this.vignettes = new Vignettes({ THREE: jeu.THREE, monde: jeu.monde });
    this.groupe = 'Maisons';
    this._monter();
    jeu.surChange = (quoi) => this._rafraichir(quoi);
    jeu.surMessage = (t, annulable) => this._message(t, annulable);
    addEventListener('keydown', (e) => this._clavier(e));
  }

  bouton(nom, titre, action, classe = '') { return el('button', { class: `rond ${classe}`, type: 'button', 'aria-label': titre, title: titre, onclick: action }, icone(nom)); }

  _monter() {
    const { jeu } = this;
    this.titre = el('span', { class: 'nom' });
    this.bAnnuler = this.bouton('annuler', 'Annuler', () => jeu.annuler());
    this.bRetablir = this.bouton('retablir', 'Rétablir', () => jeu.retablir());
    this.bHeure = this.bouton('midi', "Changer l'heure", () => { const h = Object.keys(HEURES); jeu.regler(h[(h.indexOf(jeu.ville.heure) + 1) % h.length]); });
    this.haut = el('header', {},
      el('button', { class: 'pilule', type: 'button', 'aria-label': 'Mes villes', onclick: () => this._menu() }, icone('menu'), this.titre),
      el('div', { class: 'groupe' }, this.bAnnuler, this.bRetablir, el('i'), this.bHeure, this.bouton('cadrer', 'Voir toute la ville', () => jeu.cadrer())));
    this.palette = el('div', { class: 'palette', hidden: true });
    this.outils = el('nav', { class: 'outils', 'aria-label': 'Outils' }, ...OUTILS.map(([k, nom]) => el('button', {
      type: 'button', 'data-outil': k, 'aria-pressed': 'false', onclick: () => jeu.prendre(jeu.nomOutil === k && k !== 'main' ? 'main' : k),
    }, icone(k), el('span', {}, nom))));
    this.retouche = el('aside', { class: 'retouche', hidden: true, 'aria-label': 'Retoucher' });
    this.conseil = el('div', { class: 'conseil', role: 'status', hidden: true });
    this.message = el('div', { class: 'message', role: 'status', hidden: true });
    this.racine.append(this.haut, this.conseil, this.message, this.retouche, el('footer', {}, this.palette, this.outils));
  }

  _rafraichir(quoi) {
    const { jeu } = this;
    this.titre.textContent = jeu.ville.nom;
    this.bAnnuler.disabled = !jeu.histoire.peutAnnuler;
    this.bRetablir.disabled = !jeu.histoire.peutRetablir;
    this.bHeure.replaceChildren(icone(HEURES[jeu.ville.heure] ? jeu.ville.heure : 'midi'));
    document.body.classList.toggle('nuit', jeu.ville.heure === 'nuit');
    for (const b of this.outils.children) b.setAttribute('aria-pressed', String(b.dataset.outil === jeu.nomOutil));
    if (quoi === 'outil') this._palette();
    this._retouche();
    this._conseiller(quoi);
  }

  // --- Palettes ---------------------------------------------------------------

  _palette() {
    const { jeu } = this, outil = jeu.outil, nom = jeu.nomOutil;
    const choix = { route: () => Object.entries(VOIES), planter: () => Object.entries(ESSENCES), decor: () => Object.entries(OBJETS), sol: () => Object.entries(SOLS), batir: () => Object.entries(CATALOGUE).filter(([, t]) => t.groupe === this.groupe) }[nom];
    this.palette.hidden = !choix;
    if (!choix) return;
    const genre = { planter: 'arbre', decor: 'objet', batir: 'batiment' }[nom], liste = choix();
    if (genre) this.vignettes.preparer(genre, liste.map(([k]) => k));
    const cartes = el('div', { class: 'cartes' }, ...liste.map(([k, t]) => el('button', {
      type: 'button', class: 'carte', 'aria-pressed': String(outil.type === k),
      onclick: (e) => {
        if (outil.regler) outil.regler(k); else outil.type = k;
        for (const c of cartes.children) c.setAttribute('aria-pressed', String(c === e.currentTarget));
      },
    }, genre ? el('img', { src: this.vignettes.image(genre, k), alt: '', draggable: 'false' }) : el('span', { class: `echantillon ${nom}-${k}`, style: nom === 'sol' ? `--teinte:${t.teinte}` : null }), el('span', {}, t.nom))));
    const onglets = nom === 'batir' ? el('div', { class: 'onglets', role: 'tablist' }, ...GROUPES.map((g) => el('button', {
      type: 'button', role: 'tab', 'aria-selected': String(g === this.groupe),
      onclick: () => { this.groupe = g; outil.regler(Object.keys(CATALOGUE).find((k) => CATALOGUE[k].groupe === g)); this._palette(); },
    }, g))) : null;
    this.palette.replaceChildren(...[onglets, cartes].filter(Boolean));
    cartes.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  // --- Retouche ---------------------------------------------------------------

  _retouche() {
    const { jeu } = this, c = jeu.cible, r = this.retouche;
    r.hidden = !c;
    if (!c) return;
    const bati = jeu.choix.genre === 'batiment', t = bati ? CATALOGUE[c.type] : OBJETS[c.k];
    const nuancier = (titre, liste, champ, couleur) => el('div', { class: 'nuancier', role: 'group', 'aria-label': titre }, el('span', {}, titre), el('div', {}, ...liste.map((v, i) => el('button', {
      type: 'button', class: 'teinte', style: `--teinte:${couleur(v)}`, 'aria-label': `${titre} ${i + 1}`, 'aria-pressed': String((c[champ] ?? 0) === i), onclick: () => jeu.modifier({ [champ]: i }),
    }))));
    const contenu = [el('div', { class: 'tete' }, el('strong', {}, t.nom), this.bouton('fermer', 'Fermer', () => jeu.choisir(null), 'petit'))];
    if (bati) {
      contenu.push(nuancier('Façade', FACADES, 'mur', (v) => v), nuancier('Toit', TOITS, 'toit', (v) => v.teinte), nuancier(t.groupe === 'Activité' ? 'Couleur' : 'Volets', VOLETS, 'volet', (v) => v));
      if (t.niveaux[0] < t.niveaux[2]) {
        const n = (d) => { const v = c.niveaux + d; if (v >= t.niveaux[0] && v <= t.niveaux[2]) jeu.modifier({ niveaux: v }); };
        const moins = this.bouton('moins', 'Un étage de moins', () => n(-1), 'petit'), plus = this.bouton('plus', 'Un étage de plus', () => n(1), 'petit');
        moins.disabled = c.niveaux <= t.niveaux[0]; plus.disabled = c.niveaux >= t.niveaux[2];
        contenu.push(el('div', { class: 'etages' }, el('span', {}, 'Étages'), moins, el('b', {}, String(c.niveaux - 1)), plus));
      }
    } else if (t.teintes) contenu.push(nuancier('Couleur', t.teintes, 'c', (v) => v));
    const actions = [['pivoter', 'Pivoter', () => jeu.pivoter()], ['jeter', 'Supprimer', () => jeu.supprimer()]];
    if (bati) actions.unshift(['de', 'Autre version', () => jeu.modifier({ graine: jeu.graine() })], ['copier', 'Dupliquer', () => jeu.dupliquer()]);
    contenu.push(el('div', { class: 'actions' }, ...actions.map(([i, nom, f]) => el('button', { type: 'button', onclick: f }, icone(i), el('span', {}, nom)))));
    contenu.push(el('p', {}, 'Glissez-le pour le déplacer.'));
    r.replaceChildren(...contenu);
  }

  // --- Conseils et messages -----------------------------------------------------

  /** Trois phrases, une fois, au moment où elles servent. */
  _conseiller() {
    const { ville, nomOutil } = this.jeu;
    const n = ville.batiments.length;
    let t = null;
    if (!ville.routes.length) t = nomOutil === 'route' ? 'Dessinez votre première rue avec le doigt.' : 'Pour commencer, prenez Tracer.';
    else if (!n) t = nomOutil === 'batir' ? 'Touchez le bord de la rue, ou glissez le long pour une rangée de maisons.' : 'Votre rue attend ses maisons : prenez Bâtir.';
    else if (n < 4 && !this._vuGestes) t = 'Deux doigts pour tourner autour et vous approcher.';
    else this._vuGestes = true;
    this.conseil.hidden = !t;
    if (t) this.conseil.textContent = t;
  }

  _message(texte, annulable) {
    clearTimeout(this._tm);
    this.message.replaceChildren(el('span', {}, texte), ...(annulable ? [el('button', { type: 'button', onclick: () => { this.jeu.annuler(); this.message.hidden = true; } }, 'Annuler')] : []));
    this.message.hidden = false;
    this._tm = setTimeout(() => { this.message.hidden = true; }, annulable ? 6000 : 2600);
  }

  // --- Mes villes ---------------------------------------------------------------

  _menu() {
    const { jeu } = this;
    jeu.sauver();
    const boite = el('dialog', { class: 'villes', 'aria-label': 'Mes villes' });
    const fermer = () => { boite.close(); boite.remove(); };
    boite.addEventListener('cancel', () => boite.remove());
    boite.addEventListener('pointerdown', (e) => { if (e.target === boite) fermer(); });
    const nom = el('input', { type: 'text', value: jeu.ville.nom, maxlength: '60', 'aria-label': 'Nom de la ville', onchange: () => { jeu.ville.nom = nom.value.trim() || 'Ma ville'; jeu.sauver(); this._rafraichir(); } });
    const quand = (d) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(d);
    const autres = jeu.coffre.liste().filter((v) => v.id !== jeu.id).map((v) => {
      const jeter = this.bouton('jeter', `Supprimer ${v.nom}`, () => {
        // Deux touches : une ville ne se perd pas d'un doigt qui glisse.
        if (!jeter.dataset.sur) { jeter.dataset.sur = '1'; jeter.classList.add('sur'); jeter.replaceChildren('Supprimer ?'); return; }
        jeu.coffre.oublier(v.id); ligne.remove();
      }, 'petit');
      const ligne = el('li', {}, el('button', { type: 'button', class: 'ouvrir', onclick: () => { fermer(); jeu.ouvrir(v.id); } }, el('strong', {}, v.nom), el('small', {}, `${v.batiments} bâtiment${v.batiments > 1 ? 's' : ''}, ${quand(v.date)}`)), jeter);
      return ligne;
    });
    const fichier = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
      const f = fichier.files[0];
      if (!f) return;
      try { jeu.importer(await f.text()); fermer(); } catch (e) { this._message(e.message); }
    } });
    const large = (texte, action, classe = '') => el('button', { type: 'button', class: `large ${classe}`, onclick: action }, texte);
    boite.append(
      el('div', { class: 'tete' }, nom, this.bouton('fermer', 'Fermer', fermer, 'petit')),
      el('div', { class: 'rangee' },
        large('Nouvelle vallée', () => { fermer(); jeu.nouvelle({ nom: 'Nouvelle ville' }); }, 'plein'),
        large('Nouvelle plaine', () => { fermer(); jeu.nouvelle({ nom: 'Nouvelle ville', riviere: false }); }, 'plein')),
      large('Montreuil-Bellay, ébauche', () => { fermer(); jeu.sauver(); jeu.charger(jeu.montreuilBellay({ complet: false }), jeu.coffre.nouvelId()); jeu.sauver(); }, 'plein'),
      large('Montreuil-Bellay, complet', () => { fermer(); jeu.sauver(); jeu.charger(jeu.montreuilBellay({ complet: true }), jeu.coffre.nouvelId()); jeu.sauver(); }),
      large("Visiter le bourg d'exemple", () => { fermer(); jeu.sauver(); jeu.charger(exemple(jeu.monde), jeu.coffre.nouvelId()); jeu.sauver(); }),
      ...(autres.length ? [el('h2', {}, 'Mes autres villes'), el('ul', {}, ...autres)] : []),
      el('div', { class: 'rangee' }, large('Exporter', () => this._exporter()), large('Importer', () => fichier.click()), fichier),
      el('small', {}, 'Montreuil-Bellay : © les contributeurs d’OpenStreetMap (ODbL), relief © Mapterhorn.'));
    document.body.append(boite);
    boite.showModal();
    nom.blur();
  }

  async _exporter() {
    const { jeu } = this, nom = `${jeu.ville.nom.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'ville'}.json`;
    const f = new File([jeu.exporter()], nom, { type: 'application/json' });
    // Sur iPad, la feuille de partage range le fichier où l'on veut ; ailleurs, un téléchargement.
    if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ files: [f] }); } catch { /* feuille refermée */ } return; }
    const a = el('a', { href: URL.createObjectURL(f), download: nom });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  _clavier(e) {
    if (e.target.matches?.('input') || document.querySelector('dialog[open]')) return;
    const { jeu } = this, k = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && k === 'z') { e.preventDefault(); if (e.shiftKey) jeu.retablir(); else jeu.annuler(); }
    else if (e.metaKey || e.ctrlKey) return;
    else if (k === 'escape') { if (jeu.choix) jeu.choisir(null); else jeu.prendre('main'); }
    else if (k === 'backspace' || k === 'delete') jeu.supprimer();
    else if (k === 'r') jeu.pivoter();
    else if (k >= '1' && k <= '7') jeu.prendre(OUTILS[k - 1][0]);
  }
}
