import {spawn} from "node:child_process";
import {existsSync,readFileSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath} from "node:url";

const root=dirname(fileURLToPath(import.meta.url));
const release=join(root,"build","release");
const site=existsSync(join(release,"index.html"))?release:root;
const base=readFileSync(join(site,"index.html"),"utf8").match(/<base\s+href="(\.\/versions\/[a-z0-9-]+\/)"/i);
const runtime=base?join(site,...base[1].split("/").filter(part=>part&&part!==".")):site;
if(!existsSync(join(runtime,"vendor","three.module.js"))){
  console.error("The local viewer files are missing. Restore the prepared site before starting.");
  process.exit(1);
}
const port=Number(process.env.PORT||5184);
const url=`http://[::1]:${port}`;
function openBrowser(){
  if(!process.argv.includes("--no-open")){
    const browser=spawn(process.env.ComSpec||"cmd.exe",["/c","start","",url],{stdio:"inherit"});
    browser.on("error",error=>console.error("Could not open the browser:",error.message));
  }
}
async function start(){
  let response,body;
  try{
    response=await fetch(url,{signal:AbortSignal.timeout(3000)});
    body=await response.text();
  }catch(error){
    if(error.cause?.code!=="ECONNREFUSED"){
      console.error("Could not check the local viewer:",error.message,error.cause?.code||"");
      process.exitCode=1;return;
    }
  }
  if(response){
    if(!response.ok||body!==readFileSync(join(site,"index.html"),"utf8")){
      console.error(`Port ${port} answers, but it is not the saved duplex entry. Stop that server before retrying.`);
      process.exitCode=1;return;
    }
    console.log(`Using the running RT Nagar duplex: ${url}`);openBrowser();return;
  }
  const server=spawn(process.execPath,["server.mjs"],{cwd:site,stdio:["inherit","pipe","inherit"]});
  let output="",opened=false;
  server.stdout.on("data",data=>{
    process.stdout.write(data);output=(output+data).slice(-4096);
    if(!opened&&output.includes(url)){opened=true;openBrowser();}
  });
  server.on("error",error=>{console.error("Could not start the local viewer:",error.message);process.exitCode=1;});
  server.on("exit",code=>{process.exitCode=code??1;});
}
await start();
