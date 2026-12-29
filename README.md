# Bourgade

Un bac à sable pour dessiner de petites villes françaises, au doigt, sur iPad :
tracer des rues, poser et retoucher des bâtiments, planter, décorer. Ni gestion,
ni objectif.

**Jouer : https://jbmvl.github.io/bourgade/**

## Lancer

`npm start`, puis ouvrir http://localhost:4180/. Rien à compiler ; `three` vient
d'un CDN. Tests : `npm install`, puis `npm test`.

La branche `main` est publiée telle quelle par GitHub Pages.

## Organisation

| Dossier | Rôle |
| --- | --- |
| `monde/` | terrain, sol peint, tracé des rues, pont vers la voirie du moteur |
| `bati/` | catalogue des bâtiments, implantation sur la rue, jardins |
| `decor/` | arbres, mobilier, cultures, haies et murets, passants et voitures |
| `lieux/` | bourgs réels, produits par `scripts/lieu/` : ne pas modifier à la main |
| `moteur/` | fichiers repris de WorldPaint, jamais modifiés ici |
| `jeu/` | données et sauvegarde de la ville, outils, caméra, lumière, interface |

## Règle : le moteur d'abord

Bourgade s'appuie sur [WorldPaint](https://github.com/jbmvl/worldpaint), dont
`moteur/` est une copie partielle (commit dans `moteur/VERSION`). Avant de
dessiner ou de calculer quelque chose ici, chercher dans WorldPaint. Une
correction du moteur se fait là-bas, puis `npm run moteur` met la copie à jour
depuis `../worldpaint`.

**Vient de WorldPaint** : chaussées, carrefours, trottoirs, marquage, ponts,
arbres et leur vent, haies, murets, buissons, toutes les cultures, mobilier, lampadaires et
leur lumière, passants, couleurs du thème, tirages déterministes.

**Propre au jeu**, avec la raison :

- **Bâtiments** (`catalogue.js`, `macon.js`) : `BuildingLayer` fond une tuile
  entière en un maillage ; ici chaque maison se saisit, se tourne, se recolore.
  Stores et devantures vont avec.
- **Relief** (`relief.js`, `bruit.js`) : celui du moteur vient de tuiles
  d'altitude.
- **Grain du sol** (`grain.js`) : le même que `lowPolyGrain.js`, qui n'existe
  qu'en GLSL ; il faut ici la hauteur côté CPU pour poser les objets.
- **Sol peint, eau, lumière** : une maquette posée sur une table, sans horizon,
  là où le moteur éclaire un paysage sous un ciel.
- **Voiture, puits, table à parasol, grille d'école, cabane** : absents du
  moteur, ou non exportés (les tables de terrasse de `buildingLayer.js`).
- **Vent des arbres** : son amplitude est recopiée de `vegetationLayer.js`, qui
  ne l'exporte pas.

## Décisions structurantes

- Une culture est un sol peint (`SOLS`, champ `culture`). `decor/cultures.js` en
  fait la « carte du sol » que lisent `CropLayer` (tiges) et `buildRows` (rangs).
  Le semis de détail couvre toute la maquette : les bandes lointaines du moteur
  sont faites pour un regard au ras du sol. Labour, chaume, levée et rizière
  n'ont que leur couleur, comme dans le moteur ; la rizière y perd son reflet
  d'eau, qui vit dans le shader de terrain.
- Les rues du joueur sont servies au moteur comme une fausse tuile
  OpenStreetMap (`voirie.js`) : toutes ses règles de carrefour s'appliquent.
- Le jeu s'ouvre sur une ébauche de Montreuil-Bellay (`jeu/ebauche.js`), tirée
  du bourg complet, lui aussi au menu. `scripts/lieu/ville.mjs`
  traduit un relevé OpenStreetMap en pièces du jeu : ce sont des bâtiments et
  des rues ordinaires, tous modifiables. `carte.lieu` désigne le relief relevé ;
  sans lui, le relief est tiré de `carte.graine`.
- Une ville enregistrée ne contient que ce que le joueur a posé. Jardins,
  parcelles et détails sont recalculés d'une graine.
- Un bâtiment est un maillage ; arbres et mobilier sont en instances ; jardins
  et haies tiennent en deux maillages pour toute la ville.

## Données

Montreuil-Bellay : rues, bâtiments, arbres et rives © les contributeurs
d'[OpenStreetMap](https://www.openstreetmap.org/copyright) (licence ODbL) ;
altitudes © [Mapterhorn](https://mapterhorn.com/attribution).
