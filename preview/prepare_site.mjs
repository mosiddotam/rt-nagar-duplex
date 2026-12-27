import { cp, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root=dirname(fileURLToPath(import.meta.url));
await mkdir(join(root,"vendor"),{recursive:true});
for(const file of ["three.module.js","three.core.js"]) {
  await cp(join(root,"node_modules","three","build",file),join(root,"vendor",file));
}
await cp(join(root,"node_modules","three","examples","jsm"),join(root,"vendor","addons"),{recursive:true});
await cp(join(root,"node_modules","three","LICENSE"),join(root,"vendor","THREE-LICENSE.txt"));
console.log("Offline static Three.js files ready.");
