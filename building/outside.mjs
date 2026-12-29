/* outside.mjs: the neighbourhood round the flat on all four sides, by day, in the evening and at night.
   const o = await createOutside({ THREE, loader, renderer, base: './assets/outside/', time: 'day' });
   scene.add(o.group); await o.set('evening'); o.tick(seconds); o.dispose();
   loader: a GLTFLoader with the DRACO decoder set. Same axes as the rooms: x east, y up, z = minus north, metres.
   Unlit shaders: they use no lamps, shadows or environment of the scene. */
const WEIGHTS = {
  /* the sun stands behind the fronts opposite: seen from upstairs, houses (up) and far city (land) are lifted so that the view keeps its colour */
  day: { day: 1.13, up: 1.75, land: 1.45, dusk: 0, lamp: 0, lit: 0, on: [0, 0], sky: 1.13, far: 1.24 },
  evening: { day: 0, dusk: 0.17, lamp: 1, lit: 1.15, on: [1, 0], sky: 0.17, far: 1 },
  night: { day: 0, dusk: 0.036, lamp: 1, lit: 1.0, on: [0, 1], sky: 0.030, far: 1 },
};
const LIGHT = /* glsl */`
  uniform float uDay, uDusk, uLamp, uReveal; uniform vec3 uRange, uDuskCol, uWarm;
  vec3 lit(vec3 day, float dusk, float lamp) { return day*day*uRange.x*uDay + dusk*dusk*uRange.y*uDusk*uDuskCol + lamp*lamp*uRange.z*uLamp*uWarm; }`;
const TAIL = /* glsl */`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;
const SOLID_V = /* glsl */`
  attribute vec2 uv1; attribute vec4 _tint, _l0, _l1;
  varying vec2 vUv, vLu; varying vec3 vTint, vPos; varying vec4 vL0; flat varying vec4 vInfo; varying float vLamp;
  void main() { vUv = uv; vLu = uv1; vTint = _tint.rgb*_tint.rgb; vL0 = _l0; vLamp = _l1.r; vInfo = vec4(floor(_tint.a*255.+.5), _l1.g*3., _l1.b*2.008, 0.); vec4 p = modelMatrix*vec4(position, 1.); vPos = p.xyz; gl_Position = projectionMatrix*viewMatrix*p; }`;
const SOLID_F = /* glsl */`
  uniform sampler2DArray uSurf, uWin, uWinLit; uniform sampler2D uLightDay, uLightNight; uniform vec2 uOn; uniform float uLit, uSky; uniform vec3 uLow, uMid, uTown;
  varying vec2 vUv, vLu; varying vec3 vTint, vPos; varying vec4 vL0; flat varying vec4 vInfo; varying float vLamp; ${LIGHT}
  vec3 mirrored(vec3 n, vec3 v, vec3 light, float rough) { vec3 r = reflect(v, n); float up = smoothstep(.02 - rough, .42 + rough, r.y); return mix(uTown*(light*.6 + uLow*uSky*.25), mix(uLow, uMid, smoothstep(.2, .7, r.y))*uSky, up); }
  void main() {
    vec3 light; float k = vInfo.x;
    if (vLu.x >= 0.) { vec3 a = uDay > 0. ? texture2D(uLightDay, vLu).rgb : vec3(0.); vec2 b = uDusk > 0. ? texture2D(uLightNight, vLu).rg : vec2(0.); light = lit(a, b.x, b.y); }
    else light = lit(vL0.rgb, vL0.a, vLamp);
    vec3 c, n = normalize(cross(dFdx(vPos), dFdy(vPos)) + vec3(0., 1e-12, 0.)), v = normalize(vPos - cameraPosition); float f = pow(max(0., 1. - abs(dot(n, v))), 5.);
    if (k < LAYERS) { c = texture(uSurf, vec3(vUv, k)).rgb*2.*vTint*light; if (vInfo.z > .5) c += mirrored(n, v, light, vInfo.z > 1.5 ? 0. : .25)*(vInfo.z > 1.5 ? .06 + .94*f : .035 + .5*f); }
    else {
      vec4 w = texture(uWin, vec3(vUv, k - LAYERS)); float on = mod(vInfo.y + .5, 2.) >= 1. ? uOn.x : 0.; if (vInfo.y > 1.5) on = max(on, uOn.y);
      c = w.rgb*light + w.a*mirrored(n, v, light, 0.)*(.055 + .945*f)*.85; if (on > 0.) c += texture(uWinLit, vec3(vUv, k - LAYERS)).rgb*on*uLit;
    }
    gl_FragColor = vec4(c, uReveal); ${TAIL}
  }`;
const LEAF_V = /* glsl */`
  attribute vec4 _tint, _l0, _l1; uniform float uTime; varying vec2 vUv; varying vec3 vTint, vPos; varying vec4 vL0; varying float vLamp;
  void main() { vUv = uv; vTint = _tint.rgb*_tint.rgb*1.6; vL0 = _l0; vLamp = _l1.r; vec4 p = modelMatrix*vec4(position, 1.); float a = _tint.a*40.; vec3 q = p.xyz*.9 + a;
    p.xyz += _l1.g*2.*vec3(sin(uTime*1.1 + q.y + q.x*.6), .5*sin(uTime*1.7 + q.x + q.z), sin(uTime*.9 + q.y*.8 + q.z*.7))*.028; vPos = p.xyz; gl_Position = projectionMatrix*viewMatrix*p; }`;
const LEAF_F = /* glsl */`
  uniform sampler2D uLeaves; varying vec2 vUv; varying vec3 vTint, vPos; varying vec4 vL0; varying float vLamp; ${LIGHT}
  void main() {
    vec2 q = vUv*float(textureSize(uLeaves, 0).x), dx = dFdx(q), dy = dFdy(q); float m = max(0., .5*log2(max(1e-9, max(dot(dx, dx), dot(dy, dy))))); vec4 t = texture2D(uLeaves, vUv);
    float a = t.a*(1. + min(m, 5.)*.28); a = clamp((a - .5)/max(fwidth(a), .02) + .5, 0., 1.); if (a < .06) discard;
    gl_FragColor = vec4(t.rgb*vTint*lit(vL0.rgb, vL0.a, vLamp)*1.12, a*uReveal); ${TAIL}
  }`;
const FAR_V = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }`;
const FAR_F = /* glsl */`uniform sampler2D uPic; uniform float uScale, uFade, uLand, uReveal; varying vec2 vUv; void main() { vec3 a = texture2D(uPic, vUv).rgb; gl_FragColor = vec4(a*a*uScale*uFade*mix(uLand, 1., smoothstep(.46, .60, vUv.y)), uReveal); ${TAIL}
  gl_FragColor.rgb += (fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5)/255.; }`;

export async function createOutside({ THREE, loader, renderer, base = './assets/outside/', time = 'day', version = '', first = null }) {
  const v = version ? `?v=${version}` : '', url = f => base + f + v, group = new THREE.Group(), trash = []; group.name = 'outside';
  const response = await fetch(url('outside.json'));
  if (!response.ok) throw new Error(`outside: manifest HTTP ${response.status}`);
  const info = await response.json(), keep = o => (trash.push(o), o);
  const picture = async f => { const r = await fetch(url(f)); if (!r.ok) throw new Error(`outside: ${f} HTTP ${r.status}`); return createImageBitmap(await r.blob(), { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); };
  const pixels = i => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const turned = async f => { const r = await fetch(url(f)); if (!r.ok) throw new Error(`outside: ${f} HTTP ${r.status}`); return createImageBitmap(await r.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); };
  /* the decoded picture is only needed until it lies on the graphics card; refresh() fetches it once more */
  const flat = async (f, colour, mips = true) => { const t = keep(new THREE.Texture(await turned(f)));
    t.onUpdate = () => { const { width, height } = t.image; t.image.close?.(); t.image = { width, height }; }; t.userData.again = async () => { const b = await turned(f); if (trash.includes(t)) { t.image = b; t.needsUpdate = true; } else b.close(); }; t.flipY = false; t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.generateMipmaps = mips; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.anisotropy = mips ? aniso : 1; t.needsUpdate = true; return t; };
  /* rows are turned over so that v runs upwards, picture by picture */
  const stack = (i, mask, n, wrap) => { const s = i.width, a = pixels(i), b = mask && pixels(mask), out = new Uint8Array(s*s*4*n), row = s*4; for (let k = 0; k < n; k++) for (let y = 0; y < s; y++) { const from = (k*s + s - 1 - y)*row, to = (k*s + y)*row; out.set(a.subarray(from, from + row), to); if (b) for (let x = 3; x < row; x += 4) out[to + x] = b[from + x - 3]; }
    i.close(); mask?.close(); const t = keep(new THREE.DataArrayTexture(out, s, s, n)); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t; };
  const lightMaps = new Map();
  const light = t => {
    const key = t === 'day' ? 'day' : 'night';
    if (!lightMaps.has(key)) lightMaps.set(key, flat(`outside-light-${key}.jpg`, false).catch(e => {
      lightMaps.delete(key); throw e;
    }));
    return lightMaps.get(key);
  };
  const R = info.light, vec = a => new THREE.Vector3(...a), shared = { uDay: { value: 1 }, uDusk: { value: 0 }, uLamp: { value: 0 }, uReveal: { value: 0 }, uRange: { value: new THREE.Vector3(R.day, R.dusk, R.lamp) }, uDuskCol: { value: vec(R.duskcol || [1, 1, 1]) }, uWarm: { value: vec(R.warm || [1, .77, .5]) }, uTime: { value: 0 } };
  /* far away: ground, houses and sky as one round picture, laid on a floor, a wall and a dome */
  const skies = [], LO = -26, HI = 24, WALL = 88, FLOOR = -12.25 - info.centre[1], rad = Math.PI/180, far = (rings, lo, hi) => { const n = 240, pos = [], uv = [], ix = []; rings.forEach(([r, h, e]) => { for (let i = 0; i <= n; i++) { const a = (i/n - .5)*2*Math.PI; pos.push(r*Math.sin(a), h, -r*Math.cos(a)); uv.push(i/n, (e - lo)/(hi - lo)); } }); for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) { const p = j*(n + 1) + i, q = p + n + 1; ix.push(p, p + 1, q + 1, p, q + 1, q); } const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); return g; };
  const floorEdge = Math.atan2(FLOOR, WALL)/rad, band = [], dome = []; for (let i = 0; i <= 16; i++) { const e = LO + .4 + (floorEdge - LO - .4)*i/16; band.push([-FLOOR/Math.tan(-e*rad), FLOOR, e]); } for (let i = 1; i <= 24; i++) { const e = floorEdge + (HI - floorEdge)*i/24; band.push([WALL, WALL*Math.tan(e*rad), e]); }
  const top = WALL/Math.cos(HI*rad); for (let i = 0; i <= 14; i++) { const e = HI + (90 - HI)*i/14; dome.push(i ? [top*Math.cos(e*rad), top*Math.sin(e*rad), e] : [...band.at(-1)]); }
  const sky = (name, geometry) => { const m = keep(new THREE.ShaderMaterial({ name, vertexShader: FAR_V, fragmentShader: FAR_F, uniforms: { uPic: { value: null }, uScale: { value: 1 }, uFade: { value: 1 }, uLand: { value: 1 }, uReveal: shared.uReveal }, side: THREE.DoubleSide })), o = new THREE.Mesh(geometry, m); o.name = name; o.position.set(...info.centre); o.updateMatrix(); o.matrixAutoUpdate = false; o.frustumCulled = false; o.renderOrder = 2; o.raycast = () => {}; skies.push(o); return m; };
  const wall = sky('outside far', far(band, LO, HI)), roof = sky('outside sky', far(dome, HI, 90)), views = new Map(); let now = null, asked = 0, lift = 1;
  const view = t => { if (!views.has(t)) views.set(t, Promise.all([flat(`outside-${t}-band.jpg`, false), flat(`outside-${t}-top.jpg`, false, false)]).then(p => { p.forEach(q => { q.wrapS = THREE.RepeatWrapping; }); return p; }).catch(e => { views.delete(t); throw e; })); return views.get(t); };
  /* Only the time of day that is shown stays on the graphics card, and the one just asked for: the others are given back and load again when they are chosen. */
  const free = t => { t.dispose(); t.image?.close?.(); const i = trash.indexOf(t); if (i >= 0) trash.splice(i, 1); };
  let wanted = null, standing = []; const half = t => t === 'day' ? 'day' : 'night', tidy = () => {
    for (const [t, p] of views) if (t !== now && t !== wanted && !standing.includes(t)) { views.delete(t); p.then(q => q.forEach(free), () => {}); }
    for (const [k, p] of lightMaps) if (k !== half(now) && k !== half(wanted)) { lightMaps.delete(k); solid.uniforms[k === 'day' ? 'uLightDay' : 'uLightNight'].value = null; p.then(free, () => {}); }
  };
  /* one picture to the card per frame, while the old view is still shown */
  const frame = () => new Promise(go => { const on = () => { clearTimeout(t); go(); }, t = setTimeout(on, 80); requestAnimationFrame(on); });
  /* the far view is there long before the houses: first() gets a copy of it that stands in for the whole view; set(time) changes it, dispose() ends it */
  if (first) {
    const stand = new THREE.Group(), copies = skies.map(o => { const c = o.clone(); c.name = `${o.name} first`; c.material = o.material.clone(); c.material.uniforms.uReveal.value = 1; c.raycast = () => {}; stand.add(c); return c.material; }); let wanted = 0; stand.name = 'outside first';
    const early = { group: stand, async set(t) { const w = WEIGHTS[t], my = ++wanted; if (!w) throw new Error(`outside: unknown time ${t}`); standing = [standing[0], t]; const p = await view(t); if (my !== wanted) return; standing = [t]; copies.forEach((m, i) => { const u = m.uniforms; u.uPic.value = p[i]; u.uScale.value = info.pano[t]; u.uFade.value = w.far; u.uLand.value = w.land || 1; }); }, dispose() { wanted++; stand.removeFromParent(); copies.forEach(m => m.dispose()); standing = []; if (now) tidy(); } };
    early.set(time).then(() => first(early)).catch(e => console.error('outside: the far view could not come first', e));
  }
  const [gltf, surf, win, glass, winLit, leaf, shape, initialLight] = await Promise.all([loader.loadAsync(url('outside.glb')), picture('outside-surfaces.jpg'), picture('outside-windows.jpg'), picture('outside-windows-glass.jpg'), picture('outside-windows-lit.jpg'), picture('outside-leaves.jpg'), picture('outside-leaves-shape.jpg'), light(time)]);
  const lightDay = time === 'day' ? initialLight : null, lightNight = time === 'day' ? null : initialLight;
  const solid = keep(new THREE.ShaderMaterial({ name: 'outside solid', vertexShader: SOLID_V, fragmentShader: SOLID_F.replaceAll('LAYERS', info.layers.toFixed(1)), uniforms: { ...shared, uSurf: { value: stack(surf, null, info.layers, true) }, uWin: { value: stack(win, glass, info.cells, false) }, uWinLit: { value: stack(winLit, null, info.cells, false) }, uLightDay: { value: lightDay }, uLightNight: { value: lightNight }, uOn: { value: new THREE.Vector2() }, uLit: { value: 0 }, uSky: { value: 1 }, uLow: { value: new THREE.Vector3() }, uMid: { value: new THREE.Vector3() }, uTown: { value: new THREE.Vector3(.42, .38, .32) } } }));
  const both = leaf.width, colour = pixels(leaf), cut = pixels(shape), rgba = new Uint8Array(both*both*4); for (let y = 0; y < both; y++) { const from = (both - 1 - y)*both*4, to = y*both*4; rgba.set(colour.subarray(from, from + both*4), to); for (let x = 3; x < both*4; x += 4) rgba[to + x] = cut[from + x - 3]; }
  leaf.close(); shape.close(); const leaves = keep(new THREE.DataTexture(rgba, both, both, THREE.RGBAFormat, THREE.UnsignedByteType)); Object.assign(leaves, { colorSpace: THREE.SRGBColorSpace, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: Math.min(4, aniso), needsUpdate: true });
  const green = keep(new THREE.ShaderMaterial({ name: 'outside leaves', vertexShader: LEAF_V, fragmentShader: LEAF_F, uniforms: { ...shared, uLeaves: { value: leaves } }, side: THREE.DoubleSide, alphaToCoverage: true }));
  gltf.scene.traverse(o => { if (!o.isMesh) return; keep(o.geometry); o.material.dispose(); o.material = o.name.includes('leaves') ? green : solid; o.matrixAutoUpdate = false; o.castShadow = o.receiveShadow = false; o.raycast = () => {}; o.renderOrder = o.material === green ? 1 : 0; });
  group.add(gltf.scene, ...skies);
  const raise = () => { const w = WEIGHTS[now]; if (!w) return; shared.uDay.value = w.day + ((w.up || w.day) - w.day)*lift; wall.uniforms.uLand.value = 1 + ((w.land || 1) - 1)*lift; };
  const api = {
    group, info, get time() { return now; },
    /* changes the time of day; keeps showing the old one until the new sky has arrived */
    async set(t) { const w = WEIGHTS[t]; if (!w) throw new Error(`outside: unknown time ${t}`); const my = ++asked, [[b, d], map] = await Promise.all([view(t), light(t)]); if (my !== asked) return; const s = info.sky[t], u = solid.uniforms; u[t === 'day' ? 'uLightDay' : 'uLightNight'].value = map; shared.uDusk.value = w.dusk; shared.uLamp.value = w.lamp; u.uOn.value.set(...w.on); u.uLit.value = w.lit; u.uSky.value = w.sky; u.uLow.value.set(...s.low); u.uMid.value.set(...s.mid); wall.uniforms.uPic.value = b; roof.uniforms.uPic.value = d; wall.uniforms.uScale.value = roof.uniforms.uScale.value = info.pano[t]; wall.uniforms.uFade.value = roof.uniforms.uFade.value = w.far; now = wanted = t; raise(); tidy(); },
    /* 1 = seen from the homes (default), 0 = from the street: plain sunlight, matches ground lit by its own bake */
    setDayLift(f) { lift = Math.min(1, Math.max(0, f)); raise(); },
    prepare(t) {
      if (!WEIGHTS[t]) return Promise.reject(new Error(`outside: unknown time ${t}`));
      wanted = t; return Promise.all([view(t), light(t)]).then(async ([sky, map]) => {
        for (const q of [...sky, map]) { if (wanted !== t) return; if (t !== now) { await frame(); if (wanted === t) renderer.initTexture(q); } }
        if (wanted === t) tidy();
      });
    },
    reveal(value) {
      shared.uReveal.value = value;
      group.visible = value > 0;
      for (const material of [solid, green, wall, roof]) {
        const fading = value < 1;
        if (material.transparent !== fading) {
          material.transparent = fading; material.needsUpdate = true;
        }
      }
    },
    /* the plain street in front of the house (road, footpaths, garden walls, trees, lamps, vehicles) and the plain front yard: off as soon as the detailed ones stand there */
    setNearStreetVisible(on) { gltf.scene.traverse(o => { if (/near.street$/.test(o.name)) o.visible = !!on; }); },
    setOwnPlotVisible(on) { gltf.scene.traverse(o => { if (/own.plot$/.test(o.name)) o.visible = !!on; }); },
    tick(seconds) { shared.uTime.value = seconds; },
    /* sends every picture to the graphics card once more */
    refresh() { trash.forEach(o => { if (o.userData?.again) o.userData.again().catch(e => console.error('outside: a picture could not come back', e)); else if (o.isTexture) o.needsUpdate = true; }); },
    dispose() { group.removeFromParent(); trash.forEach(o => { if (o.isTexture) o.image?.close?.(); o.dispose(); }); trash.length = 0; views.clear(); lightMaps.clear(); },
  };
  await api.set(time); api.reveal(0); return api;
}
