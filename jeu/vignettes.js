/*
 * vignettes — les images des palettes, photographiées sur les vrais modèles :
 * ce que l'on choisit est ce que l'on pose, et un nouveau bâtiment a son image
 * sans qu'on la dessine.
 */
import { nouveau } from '../bati/implantation.js';
import { ESSENCES, OBJETS, prototypeArbre } from '../decor/modeles.js';

const COTE = 176;

export class Vignettes {
  constructor({ THREE, monde }) {
    Object.assign(this, { THREE, monde });
    this.cache = new Map();
  }

  /** Photographie un lot de pièces, puis rend le contexte graphique : iPadOS en compte peu. */
  preparer(genre, noms) {
    const manque = noms.filter((n) => !this.cache.has(`${genre}|${n}`));
    if (!manque.length) return;
    const { THREE } = this, toile = document.createElement('canvas');
    const rendu = new THREE.WebGLRenderer({ canvas: toile, antialias: true, alpha: true, preserveDrawingBuffer: true });
    rendu.setSize(COTE, COTE, false);
    rendu.toneMapping = THREE.NeutralToneMapping;
    rendu.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)]; // Sans les fondations.
    const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 400);
    const soleil = new THREE.DirectionalLight('#fff3e0', 2.7);
    soleil.position.set(-0.5, 1, 0.9);
    scene.add(soleil, new THREE.HemisphereLight('#eef2f5', '#cdbfa6', 2.1));
    // Matières neuves : partager celles du jeu entre deux contextes recompilerait la scène.
    const simple = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), jetables = [simple];
    for (const nom of manque) {
      const o = this._modele(genre, nom, simple);
      o.rotation.y = genre === 'batiment' ? 0.55 : 0.5;
      scene.add(o);
      o.updateMatrixWorld(true);
      const boite = new THREE.Box3().setFromObject(o);
      // Les fondations descendent sous le sol : elles ne comptent pas dans le cadre.
      boite.min.y = Math.max(boite.min.y, 0);
      const c = boite.getCenter(new THREE.Vector3());
      const dir = new THREE.Vector3(0, 0.55, 1).normalize();
      camera.position.copy(c).addScaledVector(dir, 150);
      camera.lookAt(c);
      camera.updateMatrixWorld();
      let r = 0;
      for (let i = 0; i < 8; i++) {
        const v = new THREE.Vector3(i & 1 ? boite.max.x : boite.min.x, i & 2 ? boite.max.y : boite.min.y, i & 4 ? boite.max.z : boite.min.z).applyMatrix4(camera.matrixWorldInverse);
        r = Math.max(r, Math.abs(v.x), Math.abs(v.y));
      }
      r *= genre === 'batiment' ? 0.9 : 1.02;
      camera.left = camera.bottom = -r; camera.right = camera.top = r;
      camera.updateProjectionMatrix();
      rendu.render(scene, camera);
      this.cache.set(`${genre}|${nom}`, toile.toDataURL('image/png'));
      o.removeFromParent();
      if (genre === 'batiment') this.monde.batiments.liberer(o); else o.geometry.dispose();
    }
    for (const m of jetables) m.dispose();
    rendu.dispose();
    rendu.forceContextLoss();
  }

  _modele(genre, nom, simple) {
    const { THREE } = this;
    if (genre === 'batiment') {
      const o = this.monde.batiments.objet(nouveau(nom, 11));
      o.material = simple;
      return o;
    }
    const kit = genre === 'arbre' ? prototypeArbre(nom, 0) : OBJETS[nom].modele();
    const m = new THREE.Mesh(kit.toGeometry(THREE, `vignette-${nom}`), simple);
    if (genre === 'objet' && OBJETS[nom].teintes) { m.material = simple.clone(); m.material.color.set(OBJETS[nom].teintes[0]); }
    if (genre === 'arbre') m.scale.setScalar(ESSENCES[nom].h[0]);
    return m;
  }

  image(genre, nom) { return this.cache.get(`${genre}|${nom}`); }
}
