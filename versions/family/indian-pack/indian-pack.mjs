// Loads pack pieces with ONE shared material per library name and ONE shared texture per file.
// import { IndianPack } from './indian-pack.mjs'; const pack = new IndianPack({ THREE, GLTFLoader, dracoLoader, base:'indian-pack/' });
// const sofa = await pack.place('sofa_teak_cane');           // every placement in the manifest, as an array of groups
// pack.open(door, 'entrance_leaf', 1);                        // 0 closed, 1 open
export class IndianPack {
  constructor({ THREE, GLTFLoader, dracoLoader, base = './', anisotropy = 4, manager, small = null }) {
    Object.assign(this, { THREE, base, anisotropy, small }); this.blurred = new Map(); this.pieces = new Map(); this.materials = new Map(); this.textures = new Map(); this.variants = new Map();
    this.loader = new GLTFLoader(manager); if (dracoLoader) this.loader.setDRACOLoader(dracoLoader);
    const self = this;
    this.loader.register(parser => ({
      name: 'INDIAN_PACK_SHARED',
      loadMaterial(i) { const n = parser.json.materials[i].name; if (!self.materials.has(n)) self.materials.set(n, parser.loadMaterial(i)); return self.materials.get(n); },
      loadTexture(i) {
        const t = parser.json.textures[i], image = parser.json.images[t.source], uri = image.full ?? image.uri; if (!uri) return null;
        const file = uri.split('/').pop();
        if (self.small?.has(file) && !self.textures.has(uri)) { image.full = uri; image.uri = uri.slice(0, -file.length) + 'entry/' + file.replace(/\.\w+$/, '.webp'); self.blurred.set(uri, file); }
        if (!self.textures.has(uri)) self.textures.set(uri, parser.loadTexture(i).then(x => { if (x) x.anisotropy = self.anisotropy; else self.textures.delete(uri); return x; }));
        return self.textures.get(uri);
      },
    }));
  }
  // Replaces the small textures of the first view by the full ones, one after the other. show(texture, source) puts one in place.
  async sharpen(show) {
    this.small = null;
    for (const [uri, file] of this.blurred) {
      try {
        const texture = await this.textures.get(uri); if (!texture) continue;
        const answer = await fetch(this.base + 'textures/' + file); if (!answer.ok) throw Error(file + ' ' + answer.status);
        await show(texture, new this.THREE.Source(await createImageBitmap(await answer.blob(), { premultiplyAlpha: 'none' })));
      } catch (error) { console.warn('A sharper texture could not load; the small one stays.', error); }
    }
    this.blurred.clear();
  }
  async manifest() { return this._m ??= await (await fetch(this.base + 'manifest.json')).json(); }
  // master copy; do not change it, use get()
  load(name) {
    if (!this.pieces.has(name)) this.pieces.set(name, this.loader.loadAsync(`${this.base}models/${name}.glb`).then(g => {
      g.scene.traverse(o => { if (o.isMesh) { // GLTFLoader clones a material per file when vertex colours are present: fold the clones back together
        const m = o.material, k = `${m.name}|${m.vertexColors}|${m.flatShading}|${!!o.geometry.attributes.tangent}`;
        if (this.variants.has(k)) { if (this.variants.get(k) !== m) m.dispose(); o.material = this.variants.get(k); } else this.variants.set(k, m);
        o.castShadow = !m.transparent; o.receiveShadow = true;
      } });
      g.scene.name = name; return g.scene;
    }).catch(e => { this.pieces.delete(name); throw e; })); // a dropped connection can be retried
    return this.pieces.get(name);
  }
  async get(name) { return (await this.load(name)).clone(true); }
  async place(name, parent, floorHeight = f => 0) {
    const p = (await this.manifest()).pieces.find(q => q.name === name), out = [];
    for (const a of p.placements) {
      const o = await this.get(name), [x, y, z] = a.three.position; o.position.set(x, y + floorHeight(a.floor), z); o.rotation.y = a.three.rotationY; o.scale.x = a.mirrorX ? -1 : a.scaleX ?? 1;
      o.userData.placement = a; parent?.add(o); out.push(o);
    }
    return out;
  }
  // moving nodes carry userData: moving 'rotate' | 'slide', axis, and open_deg | open_m | rpm
  open(root, node, t) {
    const o = root.getObjectByName(node), u = o.userData; o.userData.rest ??= { p: o.position.clone(), q: o.quaternion.clone() };
    const ax = new this.THREE.Vector3(...({ x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], '-z': [0, 0, -1] })[u.axis]);
    if (u.moving === 'slide') o.position.copy(u.rest.p).addScaledVector(ax, u.open_m * t);
    else o.quaternion.copy(u.rest.q).multiply(new this.THREE.Quaternion().setFromAxisAngle(ax, (root.userData.placement?.open_limit?.[node] ?? u.open_deg) * t * Math.PI / 180));
  }
  spin(root, node, dt) { const o = root.getObjectByName(node); o.rotateY(-(o.userData.rpm ?? 50) / 60 * Math.PI * 2 * dt); }
}
