/**
 * moteur — recopie dans `moteur/` les seuls fichiers de WorldPaint que Bourgade
 * atteint par ses imports, et note le commit d'origine dans `moteur/VERSION`.
 *
 * `moteur/` ne se modifie jamais à la main : on corrige WorldPaint, puis on
 * relance `npm run moteur [chemin de worldpaint]`.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const depot = resolve(process.argv[2] ?? join(racine, '..', 'worldpaint'));
const source = join(depot, 'src'), cible = join(racine, 'moteur');
const git = (...args) => execFileSync('git', ['-C', depot, ...args], { encoding: 'utf8' }).trim();

if (!existsSync(source)) throw new Error(`WorldPaint introuvable : ${depot}`);
if (git('status', '--porcelain', '--', 'src')) throw new Error('src/ de WorldPaint a des changements non commités.');

const importsDe = (fichier) => [...readFileSync(fichier, 'utf8').matchAll(/(?:from\s*|import\s*\(?\s*)['"](\.[^'"]+)['"]/g)]
  .map((m) => resolve(dirname(fichier), m[1]));

const aSuivre = [];
for (const dossier of ['bati', 'decor', 'jeu', 'monde', 'test']) {
  for (const nom of readdirSync(join(racine, dossier))) {
    if (!/\.m?js$/.test(nom)) continue;
    for (const f of importsDe(join(racine, dossier, nom))) {
      if (f.startsWith(cible + sep)) aSuivre.push(join(source, relative(cible, f)));
    }
  }
}

const vus = new Set();
while (aSuivre.length) {
  const f = aSuivre.pop();
  if (vus.has(f)) continue;
  vus.add(f);
  aSuivre.push(...importsDe(f));
}

rmSync(cible, { recursive: true, force: true });
for (const f of vus) {
  const vers = join(cible, relative(source, f));
  mkdirSync(dirname(vers), { recursive: true });
  cpSync(f, vers);
}
cpSync(join(depot, 'LICENSE'), join(cible, 'LICENSE'));
const commit = git('rev-parse', 'HEAD');
writeFileSync(join(cible, 'VERSION'), `https://github.com/jbmvl/worldpaint/tree/${commit}\n`);
console.log(`${vus.size} fichiers repris de WorldPaint ${commit.slice(0, 7)}`);
