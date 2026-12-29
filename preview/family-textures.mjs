const SLOTS = ["map", "normalMap", "alphaMap"];
const hash = value => typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
const positive = value => Number.isInteger(value) && value > 0;
const list = material => Array.isArray(material) ? material : [material];

export function validateFamilyDetail(manifest, person) {
  if (!["mother", "son", "daughter"].includes(person) || manifest?.person !== person ||
      manifest.entry?.file !== person + ".glb" || !positive(manifest.entry.bytes) ||
      !hash(manifest.entry.sha256) || !Array.isArray(manifest.textures) || !manifest.textures.length)
    throw Error("Invalid family detail manifest: " + person);
  const keys = new Set();
  for (const spec of manifest.textures) {
    if (spec.person !== person || typeof spec.mesh !== "string" || !spec.mesh ||
        !Number.isInteger(spec.primitive) || spec.primitive < 0 ||
        typeof spec.material !== "string" || !spec.material || !SLOTS.includes(spec.slot) ||
        !["srgb", ""].includes(spec.colorSpace) || spec.slot !== "map" && spec.colorSpace !== "" ||
        spec.flipY !== false || spec.texCoord !== 0 || spec.uvTransform !== null ||
        spec.alphaTest !== null && (!Number.isFinite(spec.alphaTest) || spec.alphaTest < 0 || spec.alphaTest > 1) ||
        !positive(spec.bytes) || !positive(spec.width) || !positive(spec.height) ||
        !hash(spec.sha256) || typeof spec.file !== "string" ||
        !/^[a-z0-9_-]+\.webp$/i.test(spec.file))
      throw Error("Invalid family detail texture: " + person + "/" + spec.file);
    const key = [spec.mesh, spec.primitive, spec.material, spec.slot].join("/");
    if (keys.has(key)) throw Error("Duplicate family detail binding: " + key);
    keys.add(key);
  }
  return manifest;
}

function cloneMaterial(material) {
  const clone = material.clone();
  clone.userData = {...material.userData};
  clone.onBeforeCompile = material.onBeforeCompile;
  clone.customProgramCacheKey = material.customProgramCacheKey;
  return clone;
}

export async function upgradeFamilyTextures({THREE, avatar, scene, person, url, upload, warm}) {
  const response = await fetch(url);
  if (!response.ok) throw Error("Family detail manifest HTTP " + response.status + ": " + url);
  const manifest = validateFamilyDetail(await response.json(), person);
  const bindings = [];
  avatar.traverse(mesh => {
    if (mesh.isMesh) bindings.push({mesh, original: mesh.material, materials: list(mesh.material)});
  });
  const replacements = new Map(), textures = [], bitmaps = [], stagedMaterials = new Set();
  let committed = false;
  try {
    for (const spec of manifest.textures) {
      const owners = bindings.filter(({mesh, materials}) =>
        mesh.userData.familyMesh === spec.mesh && mesh.userData.familyPrimitive === spec.primitive &&
        materials.some(material => material.name === spec.material));
      if (!owners.length) throw Error("Missing family detail primitive: " + spec.material);
      const originals = new Set(owners.flatMap(owner =>
        owner.materials.filter(material => material.name === spec.material)));
      const first = originals.values().next().value, originalTexture = first[spec.slot];
      const colourSpace = spec.colorSpace === "srgb" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      if (!originalTexture || originalTexture.flipY !== spec.flipY ||
          originalTexture.channel !== spec.texCoord || originalTexture.colorSpace !== colourSpace ||
          spec.alphaTest != null && Math.abs(first.alphaTest - spec.alphaTest) > 1e-6)
        throw Error("Family detail changes the entry material contract: " + spec.material + "/" + spec.slot);
      for (const material of originals)
        if (material[spec.slot] !== originalTexture)
          throw Error("Family detail primitive has inconsistent entry textures: " + spec.material);
      const address = new URL(spec.file, url); address.searchParams.set("v", spec.sha256.toLowerCase());
      const fetched = await fetch(address);
      if (!fetched.ok) throw Error("Family detail texture HTTP " + fetched.status + ": " + address);
      const bytes = await fetched.arrayBuffer();
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
        byte => byte.toString(16).padStart(2, "0")).join("");
      if (bytes.byteLength !== spec.bytes || digest !== spec.sha256.toLowerCase())
        throw Error("Family detail texture integrity failed: " + spec.file);
      const bitmap = await createImageBitmap(new Blob([bytes], {type: "image/webp"}),
        {imageOrientation: "none", premultiplyAlpha: "none", colorSpaceConversion: "none"});
      bitmaps.push(bitmap);
      if (bitmap.width !== spec.width || bitmap.height !== spec.height)
        throw Error("Family detail texture dimensions failed: " + spec.file);
      const texture = originalTexture.clone();
      texture.source = new THREE.Source(bitmap);
      texture.needsUpdate = true; textures.push(texture);
      await upload(texture);
      for (const material of originals) {
        if (!replacements.has(material)) replacements.set(material, cloneMaterial(material));
        replacements.get(material)[spec.slot] = texture;
      }
    }
    const staging = avatar.clone(true); staging.visible = true;
    staging.traverse(mesh => {
      if (!mesh.isMesh) return;
      const converted = list(mesh.material).map(original => {
        const material = replacements.get(original) || cloneMaterial(original);
        stagedMaterials.add(material); return material;
      });
      mesh.material = Array.isArray(mesh.material) ? converted : converted[0];
    });
    await warm(staging);
    if (bindings.some(binding => binding.mesh.material !== binding.original))
      throw Error("Family materials changed while preparing detail: " + person);
    for (const binding of bindings) {
      const converted = binding.materials.map(material => replacements.get(material) || material);
      binding.mesh.material = Array.isArray(binding.original) ? converted : converted[0];
    }
    committed = true;
    const used = new Set(), usedImages = new Set(), usedMaterials = new Set();
    scene.traverse(mesh => {
      if (mesh.isMesh) for (const material of list(mesh.material)) {
        usedMaterials.add(material);
        for (const key of Object.keys(material))
          if (material[key]?.isTexture) {used.add(material[key]); usedImages.add(material[key].image);}
      }
    });
    const oldTextures = new Set();
    for (const [original, replacement] of replacements) {
      for (const slot of SLOTS)
        if (original[slot] && original[slot] !== replacement[slot]) oldTextures.add(original[slot]);
      if (!usedMaterials.has(original)) original.dispose();
    }
    for (const texture of oldTextures) if (!used.has(texture)) {
      if (!usedImages.has(texture.image)) texture.image?.close?.();
      texture.dispose();
    }
    for (const texture of textures) {texture.image.close(); texture.image = null;}
    return {person, textures: textures.length, bytes: manifest.textures.reduce((sum, spec) => sum + spec.bytes, 0)};
  } finally {
    const retained = committed ? new Set(replacements.values()) : new Set();
    for (const material of new Set([...stagedMaterials, ...replacements.values()]))
      if (!retained.has(material)) material.dispose();
    if (!committed) {for (const texture of textures) texture.dispose(); for (const bitmap of bitmaps) bitmap.close();}
  }
}
