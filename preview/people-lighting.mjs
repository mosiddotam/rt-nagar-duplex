export function createPeopleField(data){
  if(data.version!==1||!Array.isArray(data.points)||!data.points.length)
    throw Error("Invalid people-light field");
  const byId=new Map(),rooms=new Map();
  for(const point of data.points){
    if(typeof point.id!=="string"||typeof point.room!=="string"||byId.has(point.id)||
      !Array.isArray(point.sees)||!["position","day","lower","upper"].every(key=>
        Array.isArray(point[key])&&point[key].length===3&&point[key].every(value=>
          Number.isFinite(value)&&(key==="position"||value>=0))))
      throw Error("Invalid people-light point: "+point.id);
    byId.set(point.id,point);
    if(!rooms.has(point.room))rooms.set(point.room,[]);
    rooms.get(point.room).push(point);
  }
  for(const point of byId.values())for(const id of point.sees){
    const other=byId.get(id);
    if(!other||!other.sees.includes(point.id))throw Error("Invalid people-light visibility link: "+point.id+"/"+id);
  }
  return {
    has:room=>rooms.has(room),
    sample(room,position,clear){
      if(position.length!==3||!position.every(Number.isFinite))throw Error("Invalid people-light position");
      const points=rooms.get(room);
      if(!points)return null;
      const distance=p=>Math.hypot(...p.position.map((value,i)=>value-position[i]));
      const visible=points.filter(p=>clear(position,p.position)).sort((a,b)=>distance(a)-distance(b));
      if(!visible.length)return null;
      const nearest=visible[0];
      const neighbors=visible.filter(p=>p===nearest||nearest.sees.includes(p.id)).slice(0,4);
      const weights=neighbors.map(p=>1/Math.max(.0025,distance(p)**2)),total=weights.reduce((a,b)=>a+b,0);
      return Object.fromEntries(["day","lower","upper"].map(group=>[group,[0,1,2].map(channel=>
        neighbors.reduce((sum,p,i)=>sum+p[group][channel]*weights[i]/total,0))]));
    }
  };
}
