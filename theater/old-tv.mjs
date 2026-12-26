// Temporary: hides the old wall TV until it has left the room model and the room has been baked again.
// Delete this file, its import and its call after that.
import * as THREE from "three";

export function hideOldTelevision(model,rect,elevation=3){
  const place=new THREE.Vector3(),plan=(o,i)=>{
    place.fromBufferAttribute(o.geometry.attributes.position,i).applyMatrix4(o.matrixWorld);
    return [place.x,-place.z,place.y-elevation];};
  const body=[Infinity,Infinity,-Infinity,-Infinity];let wall;
  model.updateMatrixWorld(true);
  model.traverse(object=>{
    const {color,uv1}=object.geometry?.attributes||{},index=object.geometry?.index;
    if(!object.isMesh||!color||!index)return;
    let hidden=0;
    for(let i=0;i<index.count;i+=3){
      const ids=[index.getX(i),index.getX(i+1),index.getX(i+2)],points=ids.map(j=>plan(object,j));
      if(points.every(([x,y,z],k)=>x>rect[0]-.04&&x<rect[2]+.04&&y>rect[1]-.05&&y<rect[3]+.05&&z>.95&&z<2.3&&
        Math.max(color.getX(ids[k]),color.getY(ids[k]),color.getZ(ids[k]))<.045)){
        for(const [x,,z] of points){body[0]=Math.min(body[0],x);body[1]=Math.min(body[1],z);body[2]=Math.max(body[2],x);body[3]=Math.max(body[3],z);}
        index.setX(i+1,ids[0]);index.setX(i+2,ids[0]);hidden++;
      }else if(uv1&&points.every(([,y])=>Math.abs(y-rect[1])<.004)&&Math.max(...points.map(p=>p[2]))>2.4&&Math.min(...points.map(p=>p[2]))<.3){
        wall={object,ids,points,start:i};
      }
    }
    if(hidden)index.needsUpdate=true;
  });
  if(!wall||!Number.isFinite(body[0]))return;
  // The bake left the wall black behind the TV. Cover that with a piece of the same wall whose baked light
  // is read from just west and just east of it.
  const {object,ids,points,start}=wall,{uv,uv1,color}=object.geometry.attributes;
  const [a,b,c]=points,det=(b[0]-a[0])*(c[2]-a[2])-(c[0]-a[0])*(b[2]-a[2]);
  const read=(attribute,x,z)=>{
    const s=((x-a[0])*(c[2]-a[2])-(c[0]-a[0])*(z-a[2]))/det,t=((b[0]-a[0])*(z-a[2])-(x-a[0])*(b[2]-a[2]))/det;
    return [0,1].map(k=>{const [p,q,r]=ids.map(j=>attribute.getComponent(j,k));return p+(q-p)*s+(r-p)*t;});};
  const [west,low,east,high]=[body[0]-.09,body[1]-.09,body[2]+.09,body[3]+.09],middle=(west+east)/2;
  const position=[],normal=[],plain=[],baked=[],colours=[],triangles=[];
  for(const [from,to,edge] of [[west,middle,west],[middle,east,east]]){
    const first=position.length/3;
    for(const z of [low,high])for(const x of [from,to]){
      position.push(x,z+elevation,-(points[0][1]+.002));normal.push(0,0,-1);
      plain.push(...read(uv,x,z));baked.push(...read(uv1,edge+(edge-x)*.3,z));
      colours.push(...[0,1,2].map(k=>color.getComponent(ids[0],k)));
    }
    triangles.push(first,first+2,first+1,first+1,first+2,first+3);
  }
  const geometry=new THREE.BufferGeometry().setIndex(triangles);
  for(const [name,values,size] of [["position",position,3],["normal",normal,3],["uv",plain,2],["uv1",baked,2],["color",colours,3]])
    geometry.setAttribute(name,new THREE.Float32BufferAttribute(values,size));
  geometry.applyMatrix4(object.matrixWorld.clone().invert());
  const group=object.geometry.groups.find(g=>start>=g.start&&start<g.start+g.count);
  const cover=new THREE.Mesh(geometry,Array.isArray(object.material)?object.material[group?.materialIndex||0]:object.material);
  cover.name="Wall behind the old TV";object.add(cover);
}
