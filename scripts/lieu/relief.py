"""
relief — tire d'un lieu réel la grille que lit `monde/relief.js` : altitude du
sol et distance à la rive.

La rive est gardée en distance signée (négative dans l'eau) et non en altitude :
le relevé d'altitude lisse les berges, et une distance s'interpole sans marche
d'escalier entre deux points de la grille.

    python3 scripts/lieu/relief.py <dossier des tuiles z13> <eau.json> > lieux/montreuil-bellay.relief.js

Tuiles : Mapterhorn, encodage terrarium. Eau : réponse Overpass (`out geom`) aux
relations de la rivière.
"""
import json, math, sys
from PIL import Image

DEM, EAU = sys.argv[1:3]
LON, LAT, COTE, PAS, NIVEAU = -0.1552, 47.1322, 600, 5, 30.7
KX, KZ = 111320 * math.cos(math.radians(LAT)), 111200
PORTEE = 20

_tuiles = {}
def tuile(x, y):
    if (x, y) not in _tuiles:
        image = Image.open(f'{DEM}/{x}/{y}.webp').convert('RGB')
        _tuiles[x, y] = image.load(), image.size[0]
    return _tuiles[x, y]

def altitude(x, z):
    n = 2 ** 13
    fx = (LON + x / KX + 180) / 360 * n
    fy = (1 - math.asinh(math.tan(math.radians(LAT - z / KZ))) / math.pi) / 2 * n
    s = tuile(int(fx), int(fy))[1]
    gx, gy = fx * s - .5, fy * s - .5
    i, j = math.floor(gx), math.floor(gy)
    u, v = gx - i, gy - j
    def lire(a, b):
        r, g, c = tuile(a // s, b // s)[0][a % s, b % s]
        return r * 256 + g + c / 256 - 32768
    return (lire(i, j) * (1 - u) + lire(i + 1, j) * u) * (1 - v) + (lire(i, j + 1) * (1 - u) + lire(i + 1, j + 1) * u) * v

murs = []
for e in json.load(open(EAU))['elements']:
    for m in e['members']:
        p = [((q['lon'] - LON) * KX, -(q['lat'] - LAT) * KZ) for q in m.get('geometry', [])]
        murs += [(a, b) for a, b in zip(p, p[1:])]

def rive(x, z):
    dedans, d = False, PORTEE
    for (ax, az), (bx, bz) in murs:
        if (az > z) != (bz > z) and x < (bx - ax) * (z - az) / (bz - az) + ax:
            dedans = not dedans
        if min(ax, bx) - d > x or max(ax, bx) + d < x or min(az, bz) - d > z or max(az, bz) + d < z:
            continue
        dx, dz = bx - ax, bz - az
        t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz or 1)))
        d = min(d, math.hypot(x - ax - dx * t, z - az - dz * t))
    return -d if dedans else d

n = COTE // PAS + 1
points = [(i * PAS - COTE / 2, j * PAS - COTE / 2) for j in range(n) for i in range(n)]
print(f'''/*
 * Relief du centre de Montreuil-Bellay, produit par scripts/lieu/relief.py : ne
 * pas modifier à la main. Décimètres, rangs d'ouest en est puis du nord au sud ;
 * `sol` au-dessus du Thouet, `rive` distance à la berge, négative dans l'eau.
 *
 * Altitudes © Mapterhorn ; rivière © les contributeurs d'OpenStreetMap (ODbL).
 */
export const RELIEF = {{
  cote: {COTE}, pas: {PAS},''')
for nom, f in (('sol', lambda x, z: altitude(x, z) - NIVEAU), ('rive', rive)):
    print(f"  {nom}: [{','.join(str(round(f(x, z) * 10)) for x, z in points)}],")
print('};')
