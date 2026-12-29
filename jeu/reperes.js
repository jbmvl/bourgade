/*
 * reperes — les traits posés sur le terrain pendant un geste : rue en cours,
 * contour de sélection, cercle du pinceau, parcelles libres.
 */
export class Reperes {
  constructor({ THREE, scene, terrain }) {
    Object.assign(this, { THREE, scene, terrain });
    this.traits = new Map();
  }

  /**
   * Ruban drapé sur le sol.
   * @param {string} nom Un trait par nom : le suivant remplace le précédent.
   * @param {boolean} [options.cache] Passe derrière les bâtiments au lieu de les barrer.
   */
  trait(nom, pts, { largeur = 0.5, couleur = '#ffffff', opacite = 0.9, ferme = false, cache = false } = {}) {
    const { THREE, terrain } = this;
    let m = this.traits.get(nom);
    if (!m) {
      m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, toneMapped: false }));
      m.renderOrder = 20; m.frustumCulled = false;
      this.traits.set(nom, m); this.scene.add(m);
    }
    m.material.color.set(couleur); m.material.opacity = opacite; m.material.depthTest = cache; m.visible = pts.length > 1;
    if (!m.visible) return;
    const fins = [], boucle = ferme ? [...pts, pts[0]] : pts;
    for (let i = 0; i < boucle.length - 1; i++) {
      const [a, b] = [boucle[i], boucle[i + 1]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
      for (let k = i ? 1 : 0; k <= n; k++) fins.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    const p = new Float32Array(fins.length * 6), idx = [];
    fins.forEach((q, i) => {
      const a = fins[i - 1] ?? (ferme ? fins[fins.length - 2] : q), b = fins[i + 1] ?? (ferme ? fins[1] : q);
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
      [-1, 1].forEach((s, k) => {
        const x = q[0] - (dz / l) * s * largeur / 2, z = q[1] + (dx / l) * s * largeur / 2;
        p.set([x, Math.max(0, terrain.surfaceElevationAtLocal(x, z)) + 0.15, z], (i * 2 + k) * 3);
      });
      if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    });
    m.geometry.dispose();
    m.geometry = new THREE.BufferGeometry();
    m.geometry.setAttribute('position', new THREE.BufferAttribute(p, 3));
    m.geometry.setIndex(idx);
  }

  cercle(nom, x, z, r, options) {
    this.trait(nom, Array.from({ length: 32 }, (_, i) => [x + Math.cos((i / 32) * 6.2832) * r, z + Math.sin((i / 32) * 6.2832) * r]), { ferme: true, ...options });
  }

  effacer(...noms) { for (const [n, m] of this.traits) if (!noms.length || noms.includes(n)) m.visible = false; }
}
