export function createPageLifecycle(target){
  let leaving=false;
  target.addEventListener("pagehide",()=>{leaving=true;});
  target.addEventListener("pageshow",()=>{leaving=false;});
  return {get leaving(){return leaving;}};
}

export const pageLifecycle=createPageLifecycle(globalThis);
