export function renderCubeFace(renderer,scene,capture,face){
  if(!Number.isInteger(face)||face<0||face>5)throw Error("Invalid reflection cube face");
  if(capture.coordinateSystem!==renderer.coordinateSystem){
    capture.coordinateSystem=renderer.coordinateSystem;
    capture.updateCoordinateSystem();
  }
  capture.updateMatrixWorld(true);
  const target=renderer.getRenderTarget(),activeFace=renderer.getActiveCubeFace(),
    mip=renderer.getActiveMipmapLevel(),xr=renderer.xr.enabled,
    mipmaps=capture.renderTarget.texture.generateMipmaps;
  try{
    renderer.xr.enabled=false;
    capture.renderTarget.texture.generateMipmaps=face===5&&mipmaps;
    renderer.setRenderTarget(capture.renderTarget,face,capture.activeMipmapLevel);
    renderer.render(scene,capture.children[face]);
    if(face===5)capture.renderTarget.texture.needsPMREMUpdate=true;
  }finally{
    capture.renderTarget.texture.generateMipmaps=mipmaps;
    renderer.setRenderTarget(target,activeFace,mip);
    renderer.xr.enabled=xr;
  }
}
