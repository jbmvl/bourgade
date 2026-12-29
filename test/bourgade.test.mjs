/*
 * Bourgade : les règles qui décident de ce que devient un geste — tracé,
 * implantation, ponts, gomme, histoire, sauvegarde. Le moteur de voirie est le
 * vrai ; seule la scène est absente.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { anneau, contourDe, courber, couperPonts, evider, longueur, mettreAuPropre, projeter, simplifier } from '../monde/trace.js';
import { altitude, axeRiviere, TAILLE } from '../monde/relief.js';
import { Terrain } from '../monde/terrain.js';
import { Voirie, VOIES, voieDe } from '../monde/voirie.js';
import { CATALOGUE, FACADES, TOITS, VOLETS } from '../bati/catalogue.js';
import { batir } from '../bati/batiments.js';
import { chevauche, emprise, estLibre, implanter, nouveau, parcelle, reglerTrottoirs } from '../bati/implantation.js';
import { Coffre, Histoire, lireVille, villeVierge } from '../jeu/ville.js';
import { ajouterRoute, ajouterSol, gommer, gommerSol, placeLibre, poserGiratoire, rangerObjet, solDepuisTrace } from '../jeu/regles.js';
import { CROP_KINDS } from '../moteur/core/cropKinds.js';
import { cultureEn } from '../decor/cultures.js';
import { SOLS } from '../monde/solPeint.js';
import { ESSENCES, OBJETS, prototypeArbre } from '../decor/modeles.js';

// Les enrobés du moteur se peignent sur un canvas : ici, une toile qui ne retient rien.
const pinceau = () => new Proxy({}, {
  get: (o, k) => (k in o ? o[k] : (...a) => (k === 'createImageData' || k === 'getImageData' ? { data: new Uint8ClampedArray((a[a.length - 2] || 1) * (a[a.length - 1] || 1) * 4) } : { addColorStop() {} })),
  set: (o, k, v) => { o[k] = v; return true; },
});
globalThis.document ??= { createElement: () => { const c = { width: 1, height: 1, style: {} }, g = pinceau(); c.getContext = () => g; return c; } };

const demi = (t) => VOIES[t].demi;
reglerTrottoirs((s) => voieDe(s).trottoir);

/** Un terrain et son réseau, sans rendu. */
function lieuDe(routes, carte = { graine: 3, riviere: false }) {
  const scene = new THREE.Scene();
  const terrain = new Terrain({ THREE, scene, carte });
  const voirie = new Voirie({ THREE, scene, terrain });
  voirie.reconstruire(routes);
  voirie.border([]);
  return {
    terrain, voirie, rive: (...a) => voirie.rive(...a), surChaussee: (...a) => voirie.surChaussee(...a),
    eauEn: (...a) => terrain.eauEn(...a), dedans: (...a) => terrain.dedans(...a),
  };
}
const rue = (pts, type = 'rue', id = 1) => ({ id, type, pts });

test('un trait tremblé devient une courbe lisse aux bouts intacts', () => {
  const brut = Array.from({ length: 60 }, (_, i) => [i * 2, Math.sin(i / 9) * 14 + (i % 2 ? 0.5 : -0.5)]);
  const pts = mettreAuPropre(brut, [], demi);
  assert.deepEqual(pts[0], brut[0].map((v) => Math.round(v * 100) / 100));
  assert.ok(pts.length < brut.length);
  for (let i = 1; i < pts.length - 1; i++) {
    const a = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]), b = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]);
    assert.ok(Math.abs(b - a) < 0.6, `brisure au point ${i}`);
  }
});

test('un geste trop court ne fait pas de rue, un geste droit reste droit', () => {
  assert.equal(mettreAuPropre([[0, 0], [4, 1]], [], demi), null);
  assert.equal(mettreAuPropre([[0, 0], [20, 0.2], [40, 0]], [], demi).length, 2);
});

test("un bout de tracé proche d'une rue s'y greffe exactement", () => {
  const routes = [rue([[-50, 0], [50, 0]])];
  const pts = mettreAuPropre([[3, 5], [4, 20], [5, 45]], routes, demi);
  assert.ok(projeter(routes[0].pts, ...pts[0]).d < 0.02);
  // Repartir du bout d'une rue la prolonge plutôt que d'en border le flanc.
  assert.deepEqual(mettreAuPropre([[47, 3], [70, 20], [90, 45]], routes, demi)[0], [50, 0]);
});

test('une boucle se referme', () => {
  const brut = Array.from({ length: 40 }, (_, i) => [Math.cos(i / 6.4) * 30, Math.sin(i / 6.4) * 30]);
  const pts = mettreAuPropre(brut, [], demi);
  assert.deepEqual(pts[0], pts[pts.length - 1]);
});

test('évider coupe sur le cercle, même au milieu d\'un long segment', () => {
  const m = evider([[-50, 0], [50, 0]], 0, 0, 10);
  assert.equal(m.length, 2);
  assert.ok(Math.abs(m[0][m[0].length - 1][0] + 10) < 1e-6 && Math.abs(m[1][0][0] - 10) < 1e-6);
  assert.equal(evider([[-50, 0], [50, 0]], 0, 30, 10)[0].length, 2);
});

test('une traversée de rivière devient un pont ancré sur les berges', () => {
  const carte = { graine: 3, riviere: true }, x = 10, z = axeRiviere(x, carte.graine);
  const eau = (a, b) => altitude(a, b, carte) < 0.35;
  const m = couperPonts([[x, z - 60], [x, z + 60]], eau);
  assert.deepEqual(m.map((q) => q.pont), [false, true, false]);
  for (const p of [m[1].pts[0], m[1].pts[m[1].pts.length - 1]]) assert.ok(!eau(...p));
  assert.ok(Math.abs(m.reduce((l, q) => l + longueur(q.pts), 0) - 120) < 1e-6);
});

test('le relief reste constructible : aucune pente de terre au-delà de 45 %', () => {
  for (const graine of [1, 3, 77, 4096]) for (let x = -200; x < 200; x += 8) for (let z = -200; z < 200; z += 8) {
    const c = { graine, riviere: true }, y = altitude(x, z, c);
    if (y > 2) assert.ok(Math.hypot(altitude(x + 1, z, c) - y, altitude(x, z + 1, c) - y) < 0.45, `${graine} ${x} ${z}`);
  }
});

test('le moteur bâtit rue, carrefour, giratoire et pont depuis les tracés', () => {
  const croix = lieuDe([rue([[-60, 0], [60, 0]]), rue([[0, -60], [0, 60]], 'rue', 2)]);
  assert.equal(croix.voirie.aires.areas.length, 1);
  assert.ok(croix.surChaussee(2, 2) && !croix.surChaussee(20, 20));

  const ville = villeVierge({ graine: 3, riviere: false });
  ajouterRoute(ville, [[-60, 0], [60, 0]], 'rue');
  poserGiratoire(ville, 0, 0);
  const rond = lieuDe(ville.routes);
  assert.equal(rond.voirie.aires.areas.length, 1);
  assert.equal(rond.voirie.aires.areas[0].holes.length, 1, "l'îlot central reste un trou");
  assert.ok(!rond.surChaussee(0, 0) && rond.surChaussee(10, 0));

  const z = axeRiviere(10, 3);
  const pont = lieuDe([rue([[10, z - 60], [10, z + 60]], 'depart')], { graine: 3, riviere: true });
  assert.ok(pont.voirie.ponts.mesh || pont.voirie.ponts.group || pont.voirie.ponts.bridges, 'un ouvrage est dessiné');
});

test('le terrain suit la rue et garde ses facettes ailleurs', () => {
  const l = lieuDe([rue([[-60, 0], [60, 20]])]);
  const h = l.rive(0, 14);
  assert.ok(Math.abs(l.terrain.surfaceElevationAtLocal(h.x, h.z) - h.cotePlateforme) < 0.25);
  // Ailleurs, le sol ne porte que ses facettes.
  assert.ok(Math.abs(l.terrain.surfaceElevationAtLocal(0, 120) - l.terrain.naturalElevationAtLocal(0, 120)) <= 0.6);
});

test('un bâtiment se range à la rue, façade vers elle, et ne mord jamais dessus', () => {
  const l = lieuDe([rue([[-60, 0], [-10, 8], [60, 0]])]);
  for (const type of Object.keys(CATALOGUE)) for (const z of [-14, 22]) {
    const { b, ok } = implanter({ ...nouveau(type, 5), id: 1 }, 5, z, l, []);
    assert.ok(ok, type);
    const r = l.rive(b.x, b.z);
    assert.ok(Math.sin(b.rot) * (r.x - b.x) + Math.cos(b.rot) * (r.z - b.z) > 0, `${type} regarde la rue`);
    assert.ok(estLibre(b, l, []), type);
  }
});

test('deux maisons de ville posées côte à côte se touchent sans se chevaucher', () => {
  const l = lieuDe([rue([[-60, 0], [60, 0]])]);
  const a = { ...implanter({ ...nouveau('ville', 1), id: 1 }, 0, 8, l, []).b };
  const { b, ok } = implanter({ ...nouveau('mitoyenne', 2), id: 2 }, a.l / 2 + 4.2, 8, l, [a]);
  assert.ok(ok);
  assert.ok(!chevauche(emprise(a), emprise(b)));
  assert.ok(Math.abs(Math.abs(b.x - a.x) - (a.l + b.l) / 2) < 0.25, 'mitoyennes');
});

test('une maison se rétrécit pour combler une dent creuse', () => {
  const l = lieuDe([rue([[-60, 0], [60, 0]])]);
  const v = (id, x) => ({ ...implanter({ ...nouveau('ville', 1), id, l: 8 }, x, 8, l, []).b, id });
  const voisins = [v(1, -7.3), v(2, 7.3)];
  const { b, ok } = implanter({ ...nouveau('ville', 3), id: 3, l: 9 }, 0, 8, l, voisins);
  assert.ok(ok && b.l < 6.8 && Math.abs(b.x) < 1);
});

test('hors de toute rue, un bâtiment garde sa place et son orientation ; jamais dans l\'eau', () => {
  const l = lieuDe([rue([[-60, -100], [60, -100]])], { graine: 3, riviere: true });
  const { b, ok } = implanter({ ...nouveau('longere', 1), id: 1, rot: 0.7 }, 40, 0, l, []);
  assert.ok(ok && b.libre && b.x === 40 && b.rot === 0.7);
  assert.equal(implanter({ ...nouveau('ville', 1), id: 1 }, 0, axeRiviere(0, 3), l, []).ok, false);
});

test('les jardins s\'arrêtent avant la rue de derrière et se partagent le cœur d\'îlot', () => {
  const l = lieuDe([rue([[-60, 0], [60, 0]]), rue([[-60, 34], [60, 34]], 'rue', 2)]);
  const a = { ...implanter({ ...nouveau('ville', 1), id: 1 }, 0, 9, l, []).b };
  const b = { ...implanter({ ...nouveau('ville', 2), id: 2 }, 0, 25, l, [a]).b };
  const seul = parcelle(a, l, [a]), dos = parcelle(a, l, [a, b]);
  assert.ok(seul.fond > dos.fond && dos.fond + parcelle(b, l, [a, b]).fond <= Math.abs(b.z - a.z) - (a.p + b.p) / 2 + 0.5);
});

test('chaque type de bâtiment se construit, sans valeur invalide ni excès de triangles', () => {
  for (const type of Object.keys(CATALOGUE)) for (const niveaux of new Set(CATALOGUE[type].niveaux)) for (let graine = 1; graine < 8; graine++) {
    const m = batir({ ...nouveau(type, graine), niveaux });
    assert.ok(m.positions.every(Number.isFinite), type);
    assert.equal(m.lueurs.length, m.vertexCount);
    assert.ok(m.vertexCount / 3 < 9000, `${type} : ${m.vertexCount / 3} triangles`);
  }
  for (const t of Object.values(CATALOGUE)) {
    assert.ok(t.murs.every((i) => FACADES[i]) && t.toits.every((i) => TOITS[i]) && t.volets.every((i) => VOLETS[i]));
  }
});

test('arbres et mobilier donnent une géométrie valide', () => {
  for (const k of Object.keys(ESSENCES)) assert.ok(prototypeArbre(k, 1).positions.every(Number.isFinite), k);
  for (const k of Object.keys(OBJETS)) { const m = OBJETS[k].modele(); assert.ok(m.vertexCount > 0 && m.positions.every(Number.isFinite), k); }
});

test('une rue neuve écarte arbres et maisons sur son passage, et eux seuls', () => {
  const v = villeVierge({ riviere: false });
  v.arbres = [{ k: 'chene', x: 0, z: 1, h: 8, r: 0 }, { k: 'chene', x: 0, z: 30, h: 8, r: 0 }];
  v.batiments = [{ ...nouveau('ville', 1), id: 1, x: 20, z: 3 }, { ...nouveau('ville', 1), id: 2, x: 20, z: 30 }];
  assert.equal(ajouterRoute(v, [[-50, 0], [50, 0]], 'rue'), 1);
  assert.deepEqual([v.arbres.length, v.batiments.map((b) => b.id)], [1, [2]]);
});

test('la gomme coupe une rue, efface un rond-point entier et respecte le reste', () => {
  const v = villeVierge({ riviere: false });
  v.arbres = [];
  ajouterRoute(v, [[-50, 0], [50, 0]], 'rue');
  assert.ok(gommer(v, 0, 0, 3));
  assert.equal(v.routes.length, 2);
  poserGiratoire(v, 0, 60);
  assert.ok(gommer(v, 10, 60, 3));
  assert.ok(!v.routes.some((r) => r.type === 'giratoire') && v.routes.length === 2);
  assert.equal(gommer(v, 0, 150, 3), false);
});

test('entourer remplit, tirer un trait peint une bande ; une culture défriche', () => {
  const carre = solDepuisTrace('ble', [[0, 0], [20, 0], [20, 20], [0, 20], [0, 1]]);
  const v = villeVierge({ riviere: false });
  v.arbres = [{ k: 'chene', x: 10, z: 10, h: 8, r: 0 }, { k: 'chene', x: 40, z: 10, h: 8, r: 0 }];
  assert.equal(carre.plein, true);
  ajouterSol(v, carre);
  assert.equal(v.arbres.length, 1);
  assert.equal(solDepuisTrace('place', [[0, 0], [30, 0]]).plein, false);
  assert.ok(gommerSol(v, 10, 10) && !gommerSol(v, 10, 10));
});

test('un lampadaire se range au trottoir, une voiture dans le sens de la circulation', () => {
  const l = lieuDe([rue([[-60, 0], [60, 0]])]), v = villeVierge({ riviere: false });
  v.arbres = [];
  const lampe = rangerObjet('lampadaire', 0, 4, 0, l);
  assert.ok(lampe.z > VOIES.rue.demi && lampe.z < VOIES.rue.demi + VOIES.rue.trottoir);
  assert.ok(placeLibre(v, l, lampe.x, lampe.z, 0.6, { k: 'lampadaire' }));
  const [sud, nord] = [3, -3].map((z) => rangerObjet('voiture', 0, z, 0, l));
  assert.ok(Math.abs(Math.cos(sud.rot - nord.rot) + 1) < 1e-6, 'les deux files vont en sens contraire');
  assert.ok(!placeLibre(v, l, 0, 0, 3), "pas d'arbre sur la chaussée");
});

test('annuler et rétablir rendent exactement la ville', () => {
  const v = villeVierge(), h = new Histoire(3);
  h.repartir(v);
  const depart = JSON.stringify(v);
  ajouterRoute(v, [[-50, 0], [50, 0]], 'rue');
  assert.ok(h.noter(v));
  assert.equal(h.noter(v), false, 'un geste sans effet ne laisse pas de trace');
  const apres = JSON.stringify(v);
  assert.ok(h.annuler(v));
  assert.equal(JSON.stringify(v), depart);
  assert.ok(!h.annuler(v) && h.retablir(v));
  assert.equal(JSON.stringify(v), apres);
});

test('la sauvegarde rend la même ville, écarte les entrées abîmées et refuse un autre fichier', () => {
  const memoire = new Map();
  const c = new Coffre({ getItem: (k) => memoire.get(k) ?? null, setItem: (k, x) => memoire.set(k, x), removeItem: (k) => memoire.delete(k) });
  const v = villeVierge({ nom: 'Bellay' });
  ajouterRoute(v, [[-50, 0], [50, 0]], 'rue');
  v.batiments.push({ ...nouveau('ville', 1), id: v.suivant++ });
  assert.ok(c.sauver('a', v));
  assert.deepEqual(JSON.parse(JSON.stringify(c.ouvrir('a'))), JSON.parse(JSON.stringify(v)));
  assert.equal(c.liste()[0].nom, 'Bellay');
  const abime = lireVille({ ...v, batiments: [...v.batiments, null, { type: 'ville', x: 'là' }], routes: [...v.routes, { pts: [[0]] }] });
  assert.deepEqual([abime.batiments.length, abime.routes.length], [1, 1]);
  for (const mauvais of ['', '{}', '[1]', '{"format":99,"carte":{"graine":1}}']) assert.throws(() => lireVille(mauvais));
  c.oublier('a');
  assert.equal(c.ouvrir('a'), null);
  assert.equal(new Coffre({ getItem: () => null, setItem: () => { throw new Error('plein'); } }).sauver('a', v), false);
});

test('anneau et simplification gardent leurs invariants', () => {
  const a = anneau(5, 5, 10);
  assert.deepEqual(a[0], a[a.length - 1]);
  assert.equal(simplifier([[0, 0], [1, 0.01], [2, 0]], 0.1).length, 2);
  assert.ok(courber([[0, 0], [10, 0], [10, 10]]).some(([x, z]) => x === 10 && z === 0));
  assert.ok(Math.abs(altitude(0, 0, { graine: 3 })) < TAILLE);
});

test('chaque culture du moteur a son sol ; le dernier peint et les maisons la chassent', () => {
  const offertes = new Set(Object.values(SOLS).map((s) => s.culture).filter(Boolean));
  for (const c of [...CROP_KINDS, 'greenhouse']) assert.ok(offertes.has(c), c);
  const carre = (type, a, b) => ({ type, plein: true, r: 4, pts: [[a, a], [b, a], [b, b], [a, b]] });
  const sols = [carre('ble', 0, 40), carre('place', 0, 10)];
  assert.equal(cultureEn(sols, [], 20, 20), 'wheat');
  assert.equal(cultureEn(sols, [], 5, 5), null);
  assert.equal(cultureEn(sols, [], 60, 5), null);
  assert.equal(cultureEn(sols, [{ x: 20, z: 20, rot: 0, l: 8, p: 8 }], 22, 22), null);
  const bande = contourDe({ plein: false, r: 4, pts: [[0, 0], [30, 0]] });
  assert.deepEqual(bande.map((p) => Math.abs(p.z)), [4, 4, 4, 4]);
});

test('le centre de Montreuil-Bellay est une ville jouable, au sec et hors des chaussées', async () => {
  const { VILLE } = await import('../lieux/montreuil-bellay.ville.js');
  const ville = lireVille(JSON.stringify(VILLE));
  assert.equal(ville.carte.lieu, 'montreuil-bellay');
  for (const s of ['routes', 'batiments', 'arbres', 'sols']) assert.equal(ville[s].length, VILLE[s].length);
  assert.ok(altitude(-280, -210, ville.carte) < -1 && altitude(0, -68, ville.carte) > 15, 'rivière au nord-ouest, château sur son coteau');
  const lieu = lieuDe(ville.routes, ville.carte);
  for (const b of ville.batiments) {
    assert.ok(CATALOGUE[b.type], b.type);
    assert.ok(!lieu.surChaussee(b.x, b.z, 0) && !lieu.eauEn(b.x, b.z, 0), `bâtiment ${b.id}`);
  }
  for (const type of ['chateau', 'eglise', 'mairie', 'ecole']) assert.ok(ville.batiments.some((b) => b.type === type), type);
});

test('le relief relevé reste continu', () => {
  const carte = { graine: 3, lieu: 'montreuil-bellay' };
  let marche = 0;
  for (let x = -298; x < 298; x += 2) for (let z = -298; z < 298; z += 2) marche = Math.max(marche, Math.abs(altitude(x + 2, z, carte) - altitude(x, z, carte)));
  assert.ok(marche < 3.5, `marche de ${marche.toFixed(1)} m`);
});

test("l'ébauche de Montreuil-Bellay : la traversée, la boucle du château, des maisons groupées", async () => {
  const { VILLE } = await import('../lieux/montreuil-bellay.ville.js');
  const { ebauche } = await import('../jeu/ebauche.js');
  const ville = lireVille(JSON.stringify(ebauche(VILLE)));
  const [route, chateau, retour] = ville.routes.map((r) => r.pts);
  assert.equal(ville.routes.length, 3);
  assert.ok(route[0][1] > 290 && route.at(-1)[1] < -290, 'du bord sud au bord nord');
  const sur = (p, pts) => pts.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.5);
  assert.ok(sur(chateau[0], route), 'la rue du Château part de la route');
  assert.ok(sur(chateau.at(-1), retour), 'la place rejoint la rue du retour');
  assert.ok(sur(retour[0], route) || sur(retour.at(-1), route), 'le retour finit sur la route');
  const n = (t) => ville.batiments.filter((b) => b.type === t).length;
  assert.equal(n('chateau'), 2);
  assert.equal(n('eglise'), 2);
  assert.ok(ville.batiments.length >= 35 && ville.batiments.length <= 50, `${ville.batiments.length} bâtiments`);
});
