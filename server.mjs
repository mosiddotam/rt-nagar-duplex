import http from "node:http";
import {createReadStream} from "node:fs";
import { readFile, stat } from "node:fs/promises";
import {pipeline} from "node:stream/promises";
import { dirname, extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { gzip } from "node:zlib";
import { promisify } from "node:util";

const root=dirname(fileURLToPath(import.meta.url));
const compress=promisify(gzip);
const compressible=new Set([".html",".mjs",".js",".css",".json",".wasm"]);
const types={".html":"text/html; charset=utf-8",".mjs":"text/javascript",".js":"text/javascript",
  ".css":"text/css",".json":"application/json",".glb":"model/gltf-binary",
  ".png":"image/png",".jpg":"image/jpeg",".webp":"image/webp",".wasm":"application/wasm",
  ".mp4":"video/mp4",".webm":"video/webm"};
const handle=async(req,res)=>{
  try {
    const pathname=decodeURIComponent(new URL(req.url,"http://localhost").pathname);
    const path=resolve(root,"."+ (pathname==="/" ? "/index.html" : pathname));
    if (!path.startsWith(root+sep)) {res.writeHead(403);res.end("Forbidden");return;}
    const info=await stat(path);
    if (!info.isFile()) {res.writeHead(404);res.end("Not found");return;}
    const headers={"Content-Type":types[extname(path)]||"application/octet-stream",
      "Cache-Control":"no-cache","X-Content-Type-Options":"nosniff","Accept-Ranges":"bytes"};
    if(req.method==="HEAD"){res.writeHead(200,{...headers,"Content-Length":info.size});res.end();return;}
    if(req.headers.range){
      const match=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      let start,end;
      if(match&&(match[1]||match[2])){
        start=match[1]?Number(match[1]):Math.max(0,info.size-Number(match[2]));
        end=match[1]?match[2]?Math.min(Number(match[2]),info.size-1):info.size-1:info.size-1;
      }
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=info.size||end<start||
        (match&&!match[1]&&Number(match[2])===0)){
        res.writeHead(416,{...headers,"Content-Range":`bytes */${info.size}`});res.end();return;
      }
      res.writeHead(206,{...headers,"Content-Range":`bytes ${start}-${end}/${info.size}`,"Content-Length":end-start+1});
      await pipeline(createReadStream(path,{start,end}),res);return;
    }
    if([".mp4",".webm"].includes(extname(path))){
      res.writeHead(200,{...headers,"Content-Length":info.size});
      await pipeline(createReadStream(path),res);return;
    }
    let body=await readFile(path);
    const acceptsGzip=(req.headers["accept-encoding"]||"").split(",").some(value=>
      value.trim().split(";")[0]==="gzip"&&!/;\s*q=0(?:\.0*)?(?:;|$)/.test(value));
    const compressed=acceptsGzip&&compressible.has(extname(path));
    if(compressed)body=await compress(body);
    res.writeHead(200,{...headers,"Content-Length":body.length,
      "Vary":"Accept-Encoding",...(compressed?{"Content-Encoding":"gzip"}:{})});
    res.end(body);
  } catch(error) {
    if (error.code==="ENOENT"||error.code==="ENOTDIR") {res.writeHead(404);res.end("Not found");}
    else {console.error(error);if(res.headersSent)res.destroy(error);else{res.writeHead(500);res.end("Local server error");}}
  }
};
const port=Number(process.env.PORT||5184);
for(const host of ["127.0.0.1","::1"]){
  const server=http.createServer(handle);
  server.keepAliveTimeout=30000;
  server.listen({port,host,ipv6Only:host==="::1"},()=>{
    const address=host==="::1"?"[::1]":host;
    console.log(`RT Nagar duplex: http://${address}:${server.address().port}`);
  });
  server.on("error",error=>{console.error(`${host}: ${error.message}`);process.exitCode=1;});
}
