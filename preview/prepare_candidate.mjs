import {cp,mkdir,readFile,readdir,writeFile} from "node:fs/promises";
import {dirname,join} from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";
const root=dirname(fileURLToPath(import.meta.url)),out=join(root,process.argv[2]||join("build","candidate"));
await mkdir(out,{recursive:true});
execFileSync("python",[join(root,"uv_provenance.py"),"--out",out],{stdio:"inherit"});
execFileSync("python",[join(root,"make_previews.py"),"--out",process.argv[2]||join("build","candidate")],{stdio:"inherit"});
const metadata=JSON.parse(await readFile(join(out,"assets","metadata.json"),"utf8"));
for(const pack of metadata.pack_manifest){
  await readFile(join(out,pack.model||join("assets",pack.id+".glb")));
  if(pack.clay)continue;
  for(const group of ["day","lower","upper","fire"]){
    const png=await readFile(join(out,"assets",`${pack.id}-${group}.png`));
    if(png[25]!==6)throw Error(`Invalid RGBM alpha: ${pack.id}/${group}`);
  }
}
const runtime=(await readdir(root)).filter(name=>name.endsWith(".mjs"));
for(const name of ["style.css","vendor",...runtime]){
  await cp(join(root,name),join(out,name),{recursive:true});
}
for(const name of ["visitor.glb","motion.json","ROCKETBOX-LICENSE.md"])
  await cp(join(root,"assets",name),join(out,"assets",name));
await cp(join(root,"assets","surfaces"),join(out,"assets","surfaces"),{recursive:true});
await cp(join(root,"assets","interactions.glb"),join(out,"assets","interactions.glb"),{force:false});
if(["F4","F5"].every(floor=>metadata.pack_manifest.some(pack=>pack.floor===floor)&&
    metadata.pack_manifest.filter(pack=>pack.floor===floor).every(pack=>pack.indian))){
  const bytes=await readFile(join(out,"assets","interactions.glb"));
  if(bytes.readUInt32LE(0)!==0x46546c67)throw Error("Invalid native generic controls GLB");
  const gltf=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString("utf8"));
  const names=new Set(gltf.scenes[gltf.scene??0].nodes.map(index=>gltf.nodes[index].name));
  const expected=new Set(metadata.interactives.map(item=>item.id));
  if(names.size!==expected.size||[...names].some(name=>!expected.has(name)))
    throw Error("Native generic controls must be exported from the matching combined scene; stale control meshes would remain visible");
}
for(const name of ["wall-art.json","wall-art.glb","wall-art-atlas.jpg","wall-art-credits.json"])
  await cp(join(root,"assets",name),join(out,"assets",name),{force:false});
if(metadata.pack_manifest.some(pack=>pack.floor==="F4"&&pack.indian))
  await cp(join(root,"assets","dusk_sky.jpg"),join(out,"assets","dusk_sky.jpg"));
if(runtime.includes("family.mjs"))
  await cp(join(root,"assets","family"),join(out,"assets","family"),{recursive:true});
await mkdir(join(out,"theater"),{recursive:true});
await cp(join(root,"theater.mjs"),join(out,"theater","theater.mjs"));
await mkdir(join(out,"indian-pack"),{recursive:true});
for(const name of (await readdir(join(root,"indian-pack"))).filter(name=>name.endsWith(".mjs")))
  await cp(join(root,"indian-pack",name),join(out,"indian-pack",name));
await cp(join(root,"indian-pack","core"),join(out,"indian-pack","core"),{recursive:true});
await cp(join(root,"indian-pack","textures"),join(out,"indian-pack","textures"),
  {recursive:true,force:false});
await mkdir(join(out,"vendor","draco"),{recursive:true});
for(const name of ["draco_decoder.js","draco_decoder.wasm","draco_wasm_wrapper.js"]){
  await cp(join(root,"node_modules","three","examples","jsm","libs","draco","gltf",name),join(out,"vendor","draco",name));
}
await cp(join(root,"external","draco-LICENSE.txt"),join(out,"vendor","draco","LICENSE.txt"));
await writeFile(join(out,"vendor","draco","package.json"),'{"type":"commonjs"}\n');
let html=(await readFile(join(root,"index.html"),"utf8"))
  .replace("./app.mjs","./app-next.mjs")
  .replace("Local concept preview. Lower-resolution lighting; remaining rooms are still being refined.",
    "Local interactive concept. Detailed furnishings and baked HDR lighting; professional design and fire review required.")
  .replace("Living/dining/kitchen have a first colour/detail pass. Other rooms and interactions are unfinished, not claimed to match the reference yet.",
    metadata.pack_manifest.some(p=>p.clay)?
      "Core-room lighting test; other rooms remain clay and unfinished.":
      "All duplex rooms and the terrace are furnished and lit. Fine furniture and reflections remain simpler than the reference; parity is not claimed.")
  .replace("Original house, furnishings and procedural animation. Three.js, MIT.",
    "Original house, furnishings and procedural animation. Selected parquet, wood and tile maps: Poly Haven, CC0 (assets/surfaces/credits.json). Three.js, MIT. Draco decoder, Apache-2.0 (vendor/draco/LICENSE.txt).");
if(metadata.pack_manifest.some(p=>p.clay))
  html=html.replace("Local interactive concept. Detailed furnishings and baked HDR lighting; professional design and fire review required.",
    "Core-room lighting test. Other rooms are clay: their final materials and lighting are not loaded.");
await writeFile(join(out,"index.html"),html);
console.log("Candidate static site prepared beside the live version.");
