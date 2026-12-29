const rearLanding=([x,y])=>x>=14.05&&x<=16.55&&y>=5.70&&y<=6.60;

export function neighbourStairTarget(position,cameraPlan,verticalDirection){
  if(position?.length!==3||cameraPlan?.length!==2||
    ![...position,...cameraPlan,verticalDirection].every(Number.isFinite))
    throw Error("Neighbour switching requires finite visitor, camera-plan and travel coordinates");
  if(!verticalDirection||!rearLanding(position)||!rearLanding(cameraPlan))return null;
  const z=position[2];
  // Full-height walls hide both openings here; only the visitor's feet need a height band.
  if(z>=-1.5&&z<=-1.0)return verticalDirection<0;
  if(z>=-10.5&&z<=-10.0)return verticalDirection>0;
  return null;
}
