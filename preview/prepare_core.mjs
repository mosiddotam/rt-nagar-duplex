import {cp,mkdir,readFile,writeFile} from "node:fs/promises";
import {dirname,join} from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";
const root=dirname(fileURLToPath(import.meta.url)),directory=process.argv[2]||join("build","core-gate"),
  out=join(root,directory);
await mkdir(out,{recursive:true});
await cp(join(root,"build","detailed","assets"),join(out,"assets"),{recursive:true});
await cp(join(root,"build","candidate","assets","surfaces"),join(out,"assets","surfaces"),{recursive:true});
const path=join(out,"assets","metadata.json"),metadata=JSON.parse(await readFile(path,"utf8"));
for(const pack of metadata.pack_manifest)
  pack.clay=!["F4-Living","F4-Dining","F4-Kitchen","F4-shell","F5-shell"].includes(pack.id);
await writeFile(path,JSON.stringify(metadata,null,2));
execFileSync("python",[join(root,"make_previews.py"),"--out",directory],{stdio:"inherit"});
execFileSync(process.execPath,[join(root,"prepare_candidate.mjs"),directory],{stdio:"inherit"});
console.log("Explicit core-lighting gate prepared; other rooms are marked clay.");
