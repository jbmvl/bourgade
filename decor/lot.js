/*
 * lot — des instances d'une même forme : un appel de dessin, quel qu'en soit le nombre.
 */
/** Un lot d'instances qui grandit au besoin. */
export class Lot {
  constructor({ THREE, scene, geometrie, matiere, teinte = false, ombre = true }) {
    Object.assign(this, { THREE, scene, geometrie, matiere, teinte, ombre });
    this.capacite = 0;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3();
    this._haut = new THREE.Vector3(0, 1, 0); this._c = new THREE.Color();
  }

  reserver(n) {
    if (n > this.capacite) {
      this.maillage?.removeFromParent(); this.maillage?.dispose();
      this.capacite = Math.max(8, Math.ceil(n * 1.5));
      this.maillage = new this.THREE.InstancedMesh(this.geometrie, this.matiere, this.capacite);
      this.maillage.castShadow = this.ombre && this.portee !== false; this.maillage.receiveShadow = this.ombre;
      this.maillage.frustumCulled = false;
      if (this.teinte) this.maillage.setColorAt(0, this._c.set('#fff'));
      this.scene.add(this.maillage);
    }
    if (this.maillage) { this.maillage.count = n; this.maillage.visible = n > 0; }
    return this;
  }

  placer(i, x, y, z, rot, e, ey = e, ez = e) {
    this._m.compose(this._p.set(x, y, z), this._q.setFromAxisAngle(this._haut, rot), this._s.set(e, ey, ez));
    this.maillage.setMatrixAt(i, this._m);
  }

  teindre(i, c) { this.maillage.setColorAt(i, this._c.set(c)); }

  publier() {
    if (!this.maillage) return;
    this.maillage.instanceMatrix.needsUpdate = true;
    if (this.maillage.instanceColor) this.maillage.instanceColor.needsUpdate = true;
  }
}
