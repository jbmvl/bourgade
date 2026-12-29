/*
 * ebauche — Montreuil-Bellay réduit à son ossature : la traversée du bourg,
 * la boucle qui passe devant le château et par la place du Marché, les deux
 * églises et quelques groupes de maisons. Le joueur dessine le reste. Tirée du
 * bourg complet ; seul le contour de la place est dessiné ici.
 */
import { altitude } from '../monde/relief.js';
import { projeter } from '../monde/trace.js';

/** Chaque rue est une suite de tronçons du bourg complet, bout à bout. */
const RUES = [
  { type: 'rue', troncons: [67, 52, 63, 55, 4] }, // la traversée, du sud au nord
  { type: 'ruelle', troncons: [43, 29, 40, 36] }, // rues du Château et du Marché, puis la place
  { type: 'ruelle', troncons: [11] }, // rue du Docteur-Gaudrez, de la place à la route
];
/** Où les maisons se serrent, et combien. */
const FOYERS = [
  { x: -53, z: -2, maisons: 21 }, // place du Marché
  { x: 73, z: 139, maisons: 8 },
  { x: 192, z: 52, maisons: 7 },
];
/**
 * La place du Marché, entre la rue et les façades du nord. Le relevé n'y décrit
 * que des places de stationnement : ce contour est dessiné, pas mesuré.
 */
const PLACE = { type: 'place', plein: true, r: 4, rot: 0.3, pts: [[-71, 20], [-76, 7], [-66, 1], [-62, -5], [-49, -18], [-40, -20], [-29, -17], [-44, -6]] };
/** Seuls les arbres des rives restent : plus haut, ce sont ceux des rues et des places retirées. */
const HAUT_DES_RIVES = 6;
const REPERES = ['eglise', 'chateau', 'mairie', 'ecole'];

const loin = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function assembler(routes, { type, troncons }) {
  const pts = [];
  for (const id of troncons) {
    let bout = routes.find((r) => r.id === id).pts;
    const fin = pts.at(-1);
    if (fin && Math.hypot(bout[0][0] - fin[0], bout[0][1] - fin[1]) > 0.5) bout = [...bout].reverse();
    pts.push(...(fin ? bout.slice(1) : bout));
  }
  return { id: troncons[0], type, pts };
}

/** Vrai si le bâtiment borde l'un des tracés et lui présente sa façade. */
function borde(b, traces) {
  const devant = { x: b.x + Math.sin(b.rot) * 2, z: b.z + Math.cos(b.rot) * 2 };
  return traces.some(({ pts }) => {
    const { d } = projeter(pts, b.x, b.z);
    return d < b.p / 2 + 9 && d - projeter(pts, devant.x, devant.z).d > 1.7;
  });
}

export function ebauche(complet) {
  const routes = RUES.map((r) => assembler(complet.routes, r));
  const chateaux = complet.batiments.filter((b) => b.type === 'chateau');
  const garde = new Set(complet.batiments.filter((b) => b.type === 'eglise' || b.type === 'chateau'
    || (b.type === 'immeuble' && chateaux.some((c) => c.rot === b.rot && loin(b, c) < 35))));
  const maisons = complet.batiments.filter((b) => !garde.has(b) && !REPERES.includes(b.type) && borde(b, [...routes, PLACE]));
  for (const f of FOYERS) {
    maisons.sort((a, b) => loin(a, f) - loin(b, f) || a.id - b.id).slice(0, f.maisons).forEach((b) => garde.add(b));
  }
  return {
    ...complet, routes, batiments: complet.batiments.filter((b) => garde.has(b)),
    sols: [PLACE],
    arbres: complet.arbres.filter((a) => altitude(a.x, a.z, complet.carte) < HAUT_DES_RIVES),
    // Le château, la place et la route ensemble à l'ouverture.
    vue: { ...complet.vue, x: 55, z: 5, distance: 440 },
  };
}
