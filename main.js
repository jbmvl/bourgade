/*
 * main — l'entrée de Bourgade : assemble le jeu et l'interface, puis tourne.
 */
import * as THREE from 'three';
import { Jeu } from './jeu/jeu.js';
import { Interface } from './jeu/interface.js';

/** Navigation privée ou stockage refusé : on joue quand même, sans mémoire. */
function stockageSur() {
  try { localStorage.setItem('bourgade.essai', '1'); localStorage.removeItem('bourgade.essai'); return localStorage; }
  catch { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; }
}

const jeu = new Jeu({ THREE, toile: document.getElementById('toile'), stockage: stockageSur() });
new Interface({ jeu, racine: document.getElementById('interface') });
jeu.demarrer();
globalThis.jeu = jeu; // Pour la console et les bancs d'essai.

let avant = performance.now();
requestAnimationFrame(function image(t) {
  requestAnimationFrame(image);
  const dt = Math.min(0.1, Math.max(0, (t - avant) / 1000));
  avant = t;
  jeu.image(dt);
});
