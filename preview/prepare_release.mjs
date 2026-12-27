import {cp,mkdir,readFile,readdir,stat,writeFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {basename,dirname,join,resolve} from "node:path";
import {fileURLToPath} from "node:url";

const root=dirname(fileURLToPath(import.meta.url));
const source=join(root,process.argv[2]||join("build","refined"));
const stage=join(root,process.argv[3]||join("build","release-stage"));
const versionName=process.argv[4]??"guided";
if(!/^[a-z0-9][a-z0-9-]*$/.test(versionName))throw Error("Release version must be a lowercase name without path separators.");
const version=join(stage,"versions",versionName);
const metadata=JSON.parse(await readFile(join(source,"assets","metadata.json"),"utf8"));
if(metadata.partial_bake)throw Error("Partial bakes cannot be staged for release; finish the combined-scene check and rebakes first.");
if((await readdir(join(source,"assets"))).includes("visitor.glb")){
  const hash=createHash("sha256").update(await readFile(join(source,"assets","visitor.glb"))).digest("hex");
  if(new Set(["975ddd81fea49e85e21d1672de9af063780af15f5474af28a3a050d7a4e86c20",
    "47bfa0a2856d7ebdd1e61988c8d966cf9d6fe566b69d5a5fd1353da0707d0022"]).has(hash))
    throw Error("Rejected father visitor cannot be staged: "+hash+". Use the accepted 4a visitor until a corrected asset is approved.");
}
execFileSync("python",[join(root,"uv_provenance.py"),"--out",source],{stdio:"inherit"});
const entries=await readdir(source,{withFileTypes:true});
const activeModels=new Set(metadata.pack_manifest.map(pack=>resolve(source,pack.model||join("assets",pack.id+".glb"))));
const unusedModels=new Set(metadata.pack_manifest.flatMap(pack=>[
  join(source,"assets",pack.id+".glb"),join(source,"assets","compressed",pack.id+".glb"),
]).filter(path=>!activeModels.has(path)));
const files=entries.filter(entry=>entry.isFile()&&entry.name.endsWith(".mjs")&&entry.name!=="server.mjs").map(entry=>entry.name);
const directories=["theater","indian-pack"].filter(name=>entries.some(entry=>entry.isDirectory()&&entry.name===name));
const movieNames=["big-buck-bunny-720p.mp4","big-buck-bunny-720p.webm"];
const sharedMovies=versionName!=="guided";
const include=path=>!unusedModels.has(path)&&
  path!==join(source,"indian-pack","models")&&
  !(sharedMovies&&movieNames.includes(basename(path)));
let theaterText=null,theaterDelta=0;
if(sharedMovies&&directories.includes("theater")){
  const original=await readFile(join(source,"theater","theater.mjs"),"utf8");
  theaterText=original;
  for(const name of movieNames){
    const reference=`"./${name}"`;
    if(theaterText.split(reference).length!==2)throw Error("Unexpected theater movie reference: "+name);
    theaterText=theaterText.replace(reference,`"../../guided/theater/${name}"`);
  }
  theaterDelta=Buffer.byteLength(theaterText)-Buffer.byteLength(original);
}
async function bytes(path){
  if(!include(path))return 0;
  const info=await stat(path);
  if(!info.isDirectory())return info.size;
  const children=await readdir(path);
  return (await Promise.all(children.map(name=>bytes(join(path,name))))).reduce((sum,size)=>sum+size,0);
}
const html=await readFile(join(source,"index.html"),"utf8");
if(!html.includes("<head>")||html.includes("<base"))throw Error("Unexpected HTML base configuration");
const entryHtml=html.replace("<head>",`<head>\n<base href="./versions/${versionName}/">`);
const has=name=>entries.some(entry=>entry.isFile()&&entry.name===name);
const document=has("README.md")?(await readFile(join(source,"README.md"),"utf8"))
  .replace(/\]\((assets|vendor|indian-pack|theater)\//g,`](versions/${versionName}/$1/`):null;
const inputs=["index.html","style.css","assets","vendor",...files,...directories];
const versionBytes=(await Promise.all(inputs.map(name=>bytes(join(source,name))))).reduce((sum,size)=>sum+size,0)+theaterDelta;
const sharedMovieBytes=sharedMovies?(await Promise.all(movieNames.map(async name=>
  (await stat(join(root,"build","release-4a-publish","versions","guided","theater",name))).size)))
  .reduce((sum,size)=>sum+size,0):0;
const packageBytes=versionBytes+sharedMovieBytes+Buffer.byteLength(entryHtml)+
  (document===null?0:Buffer.byteLength(document))+(await stat(join(source,"server.mjs"))).size+
  (has(".nojekyll")?(await stat(join(source,".nojekyll"))).size:0);
if(packageBytes>260_000_000)throw Error(`Release plus movies exceeds 260 MB: ${packageBytes} bytes; old guided files are not counted.`);
await mkdir(stage);
await mkdir(version,{recursive:true});
for(const name of ["index.html","style.css","assets","vendor",...files]){
  await cp(join(source,name),join(version,name),{recursive:true,filter:include});
}
for(const name of directories){
  await cp(join(source,name),join(version,name),{recursive:true,filter:include});
}
if(theaterText!==null)await writeFile(join(version,"theater","theater.mjs"),theaterText);
await cp(join(source,"server.mjs"),join(stage,"server.mjs"));
for(const name of [".nojekyll"])
  if(entries.some(entry=>entry.isFile()&&entry.name===name))await cp(join(source,name),join(stage,name));
if(document!==null)await writeFile(join(stage,"README.md"),document);
await writeFile(join(stage,"index.html"),entryHtml);
console.log(`Release plus movies: ${packageBytes} bytes (shared movies: ${sharedMovieBytes}; old guided files excluded).`);
console.log("Static-only release staged in "+stage+"; the running release is unchanged.");
