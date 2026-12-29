/*
 * exemple — un petit bourg déjà construit, bâti par les mêmes gestes que le
 * joueur : il sert de visite et de banc d'essai de toutes les règles.
 */
import { villeVierge } from './ville.js';
import { ajouterRoute, ajouterSol, degagerBatiment, placeLibre, poserGiratoire, rangerObjet } from './regles.js';
import { mettreAuPropre } from '../monde/trace.js';
import { VOIES } from '../monde/voirie.js';
import { implanter, nouveau } from '../bati/implantation.js';
import { ESSENCES, OBJETS } from '../decor/modeles.js';
import { randomStream as suite } from '../moteur/core/groundSeed.js';

const ar = (v) => Math.round(v * 100) / 100;

export function exemple(monde) {
  const ville = villeVierge({ nom: 'Saint-Aubin-sur-Thouet', graine: 3 });
  const r = suite(2024), demi = (t) => VOIES[t].demi;
  const rue = (type, pts) => { const p = mettreAuPropre(pts, ville.routes, demi); if (p) ajouterRoute(ville, p, type); };

  rue('depart', [[36, -205], [30, -150], [38, -104], [28, -60], [14, -30], [10, 0], [16, 40], [12, 90], [22, 140], [14, 205]]);
  rue('rue', [[14, -30], [-14, -36], [-44, -30], [-72, -38], [-104, -30], [-140, -42]]);
  rue('rue', [[14, -30], [44, -26], [74, -34], [104, -26], [128, -34]]);
  rue('rue', [[-44, -30], [-50, -58], [-38, -84], [-6, -92], [30, -80]]);
  rue('ruelle', [[-14, -36], [-18, -62], [-14, -90]]);
  rue('rue', [[-72, -38], [-76, -12], [-62, 10], [-30, 14], [10, 4]]);
  rue('chemin', [[-104, -30], [-116, -76], [-96, -120], [-60, -140]]);
  rue('rue', [[18, 128], [50, 122], [80, 134], [112, 126]]);
  poserGiratoire(ville, 18, 128);
  ville.sols.push({ type: 'place', plein: true, r: 4, rot: 0.1, pts: [[-41, -34], [-18, -39], [-20, -58], [-46, -56]] });
  monde.actualiser(ville, { animer: false });

  const poser = (type, x, z) => {
    const q = implanter({ ...nouveau(type, Math.floor(r() * 1e6) + 1), id: 'n' }, x, z, monde.lieu, ville.batiments);
    if (!q.ok) return false;
    const b = { ...q.b, id: ville.suivant++, x: ar(q.b.x), z: ar(q.b.z), l: ar(q.b.l) };
    degagerBatiment(ville, b);
    ville.batiments.push(b);
    return true;
  };
  const rangee = (types, a, b, pas = 7) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(l / pas);
    for (let i = 0; i <= n; i++) poser(types[Math.floor(r() * types.length)], a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n);
  };
  const maisons = ['ville', 'mitoyenne', 'mitoyenne', 'ville'];
  poser('mairie', -58, -62); poser('eglise', -30, -100); poser('ecole', 70, -14); poser('chateau', -10, -140);
  poser('boulangerie', -20, -22); poser('cafe', -32, -20); poser('epicerie', -10, -24); poser('pharmacie', 2, -24); poser('immeuble', 28, -40);
  rangee(maisons, [-44, -18], [-66, -24]); rangee(maisons, [-60, -46], [-98, -44]); rangee(maisons, [-86, -22], [-130, -28]);
  rangee(maisons, [44, -40], [100, -40]); rangee(maisons, [20, -10], [24, 30], 8); rangee(maisons, [0, -14], [0, 24], 8);
  rangee(maisons, [20, -60], [22, -76]); rangee(maisons, [-60, -72], [-54, -92]); rangee(maisons, [40, -62], [48, -100], 8);
  rangee(['pavillon', 'pavillon', 'contemporaine'], [-66, 24], [-24, 28], 18); rangee(['pavillon', 'longere'], [-92, -8], [-84, 14], 18);
  poser('longere', -128, -84); poser('longere', -84, -118);
  poser('atelier', 44, 106); poser('hangar', 78, 116); poser('garage', 60, 146); poser('atelier', 96, 150);
  rangee(['pavillon', 'pavillon', 'contemporaine'], [0, 150], [4, 190], 18);
  for (const s of [
    { type: 'vigne', plein: true, r: 4, rot: 0.35, pts: [[70, -70], [150, -62], [160, -130], [74, -140]] },
    { type: 'ble', plein: true, r: 4, rot: -0.5, pts: [[-190, 130], [-110, 118], [-90, 180], [-180, 196]] },
    { type: 'ble', plein: true, r: 4, rot: 1.1, pts: [[-196, -60], [-150, -70], [-140, -130], [-194, -140]] }]) ajouterSol(ville, s);
  monde.actualiser(ville, { animer: false });

  const arbre = (k, x, z) => { const e = ESSENCES[k]; if (placeLibre(ville, monde.lieu, x, z, e.r)) ville.arbres.push({ k, x: ar(x), z: ar(z), h: ar(e.h[0] + r() * (e.h[1] - e.h[0])), r: ar(r() * 6.28) }); };
  const objet = (k, x, z, rot = 0) => {
    const o = rangerObjet(k, x, z, rot, monde.lieu);
    if (!placeLibre(ville, monde.lieu, o.x, o.z, OBJETS[k].r, { k })) return;
    if (OBJETS[k].teintes) o.c = Math.floor(r() * OBJETS[k].teintes.length);
    ville.objets.push({ ...o, x: ar(o.x), z: ar(o.z), rot: ar(o.rot) });
  };
  objet('fontaine', -32, -47); objet('monument', -23, -52);
  for (const [x, z] of [[-39, -41], [-25, -44], [-40, -52], [-32, -55]]) arbre('tilleul', x, z);
  objet('marche', -28, -40, 0.1); objet('marche', -35, -40, 0.1);
  for (let x = -130; x < 120; x += 19) { objet('lampadaire', x, -30 - (r() > 0.5 ? 6 : -4)); if (r() > 0.35) objet('voiture', x + 8, -30 + (r() > 0.5 ? 5 : -6)); }
  for (let z = -90; z < 40; z += 19) objet('lampadaire', 14 + (z < -40 ? 12 : 4), z);
  for (let z = -200; z < -110; z += 9) for (const d of [-8, 8]) arbre('tilleul', 33 + d, z);
  for (let i = 0; i < 26; i++) arbre(['pommier', 'cerisier', 'bouleau', 'buisson'][Math.floor(r() * 4)], -150 + r() * 190, 28 + r() * 14);
  objet('lavoir', -48, 40, 2.6); objet('moulin', 120, -156, 0.5); objet('croix', -108, -46); objet('puits', -62, -52);
  for (let i = 0; i < 6; i++) objet('paille', -170 + i * 13 + r() * 5, 150 + r() * 26, r() * 3);
  ville.vue = { x: -16, z: -32, distance: 165, azimut: 0.35, bascule: 0 };
  return ville;
}
