export function visibleMirrorSamples(corners,planes){
  let polygon=corners.map(point=>[point.x,point.y,point.z]);
  for(const {normal,constant} of planes){
    if(!polygon.length)return [];
    const distance=point=>normal.x*point[0]+normal.y*point[1]+normal.z*point[2]+constant;
    const clipped=[];
    let previous=polygon.at(-1),before=distance(previous);
    for(const point of polygon){
      const after=distance(point),inside=after>=0,wasInside=before>=0;
      if(inside!==wasInside){
        const t=before/(before-after);
        clipped.push(previous.map((value,axis)=>value+(point[axis]-value)*t));
      }
      if(inside)clipped.push(point);
      previous=point;before=after;
    }
    polygon=clipped;
  }
  if(!polygon.length)return [];
  const centre=[0,0,0];
  for(const point of polygon)for(let axis=0;axis<3;axis++)centre[axis]+=point[axis]/polygon.length;
  return [centre,...polygon];
}
