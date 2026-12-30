import * as THREE from "three";

// Sitting down and standing up, without the waits in the recordings: [second when played, second in the recording]. The clips
// made from this have these lengths, so whatever asks a clip for its duration is right. Father and son have one recording of
// 88 pictures, mother and daughter one of 148, in which she waits first, and again before she leans back.
const PACED={
  88:{sit:[[0,.05],[1.3,1.9]],stand:[[0,1.9],[1.1,.05]]},
  148:{sit:[[0,1],[.98,2.9],[1.1,3.45],[1.5,4.3]],stand:[[0,4.3],[.32,3.45],[.42,2.9],[1.2,1]]}};
// A smooth line through the points that never turns back.
function along(points,x){
  const slope=points.slice(1).map((p,i)=>(p[1]-points[i][1])/(p[0]-points[i][0]));
  const at=i=>i===0?slope[0]:i===slope.length?slope[i-1]:2/(1/slope[i-1]+1/slope[i]);
  let i=0;while(i<slope.length-1&&x>points[i+1][0])i++;
  const [x0,y0]=points[i],[x1,y1]=points[i+1],h=x1-x0,t=Math.max(0,Math.min(1,(x-x0)/h)),u=1-t;
  return y0*u*u*(1+2*t)+at(i)*h*t*u*u+y1*t*t*(3-2*t)-at(i+1)*h*t*t*u;
}
function paced(recorded,name,points){
  const duration=points.at(-1)[0],count=Math.round(duration*60),times=Float32Array.from({length:count+1},(_,i)=>duration*i/count);
  const clip=new THREE.AnimationClip(name,duration,recorded.tracks.map(track=>{
    const size=track.getValueSize(),values=new Float32Array(times.length*size),read=track.createInterpolant(new track.ValueBufferType(size));
    times.forEach((time,i)=>values.set(read.evaluate(Math.max(0,Math.min(recorded.duration,along(points,time)))),i*size));
    return new track.constructor(track.name,times.slice(),values);
  }));
  clip.recorded=recorded;return clip;
}
// Above this many times the recorded walking speed the steps get longer and not only quicker, up to a fifth.
const BRISK=1.25,LONGER=1.2;
// Only this slow does he turn with the recorded steps on the spot; faster they would slide, and he walks through the turn.
const SLOW=.4;

export class RecordedMotion {
  constructor(model, clips, receipt) {
    this.mixer = new THREE.AnimationMixer(model);
    // Somebody who borrows another person's clips gets the paced one: it knows its recording.
    const found=clips.find(clip=>clip.name==="sit"),recorded=found?.recorded||found;
    if(!recorded)throw new Error("Missing recorded sitting motion");
    const {sit,stand}=PACED[receipt.clips.sit?.last]||{sit:[[0,0],[1.4,recorded.duration]],stand:[[0,recorded.duration],[1.15,0]]};
    this.actions = new Map([...clips.filter(clip=>!["sit","stand"].includes(clip.name)),paced(recorded,"sit",sit),paced(recorded,"stand",stand)]
      .map(clip => [clip.name, this.mixer.clipAction(clip)]));
    this.receipt = receipt.clips;
    for (const name of ["idle", "walk", "run", "start", "stop", "sit", "seated", "stand", "turnLeft", "turnRight"]) {
      if (!this.actions.has(name)) throw new Error("Missing recorded visitor motion: " + name);
    }
    this.name = null;
    this.elapsed = 0;
    this.wasMoving = false;
    this.wasSeated = false;
    this.transition = null;
    this.thighs = this.middle(model);
    this.play("idle", .01);
  }
  // The two thighs and the middle of their swing in the recorded walk.
  middle(model) {
    const found = [], clip = this.actions.get("walk")?.getClip(), one = new THREE.Quaternion();
    model.traverse(bone => {
      const track = /[LR][ _]?Thigh$/.test(bone.name) && clip?.tracks.find(track => track.name === bone.name + ".quaternion");
      if (!track) return;
      const sum = new THREE.Vector4(), read = track.createInterpolant(new track.ValueBufferType(4)), first = new THREE.Vector4();
      for (let i = 0; i < 48; i++) {
        const q = new THREE.Vector4(...read.evaluate(clip.duration * i / 48));
        if (!i) first.copy(q); sum.addScaledVector(q, q.dot(first) < 0 ? -1 : 1);
      }
      found.push({ bone, middle: one.set(...sum.normalize().toArray()).clone() });
    });
    return found;
  }
  // Longer steps: each thigh swings further from the middle.
  lengthen(share) {
    const more = 1 + (share - 1) * Math.min(1, this.actions.get("walk").getEffectiveWeight());
    if (more < 1.001) return;
    const turn = new THREE.Quaternion(), axis = new THREE.Vector3();
    for (const { bone, middle } of this.thighs) {
      turn.copy(middle).invert().multiply(bone.quaternion); if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
      const half = Math.atan2(axis.set(turn.x, turn.y, turn.z).length(), turn.w);
      if (half > 1e-5) bone.quaternion.copy(middle).multiply(turn.setFromAxisAngle(axis.normalize(), 2 * half * more));
    }
  }
  // How much of the movement that plays now is over, 0 to 1.
  get through() {
    return Math.min(1, this.elapsed / this.actions.get(this.name).getClip().duration);
  }
  // How far his hips have gone between standing and the seat, 0 to 1. They are down before he leans back, and lift only after
  // he has leaned forward.
  get carried() {
    const t = this.name === "stand" ? Math.max(0, (this.through - .18) / .82) : Math.min(1, this.through / .82);
    return t * t * (3 - 2 * t);
  }
  // Seconds from one step to the next as his legs go now.
  get stepTime() {
    const action = this.actions.get(this.name);
    return ["walk", "run"].includes(this.name) ? action.getClip().duration / 2 / Math.max(.15, Math.abs(action.timeScale)) : .42;
  }
  play(name, fade = .18, once = false) {
    if (this.name === name) return;
    const next = this.actions.get(name), previous = this.actions.get(this.name);
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1);
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = once;
    next.play();
    if (previous) previous.crossFadeTo(next, fade, false);
    this.name = name;
    this.elapsed = 0;
  }
  update(dt, speed, turn, seated, paused = false, back = false) {
    if (paused) return;
    const moving = speed > .03;
    if (moving && this.transition === "stand") this.transition = null;
    if (seated !== this.wasSeated) {
      this.transition = seated ? "sit" : "stand";
      this.play(this.transition, seated ? .4 : .3, true);
    } else if (!seated && moving !== this.wasMoving && !back && !this.wasBack && !["sit", "stand"].includes(this.transition)) {
      this.transition = moving ? "start" : "stop";
      this.play(this.transition, .12, true);
    }
    this.wasMoving = moving;
    this.wasBack = back;
    if (back && moving && ["start", "stop"].includes(this.transition)) this.transition = null;
    this.wasSeated = seated;
    if (this.transition) {
      const maximum = ["start", "stop"].includes(this.transition)
        ? Math.min(this.transition === "start" ? .22 / speed : .4, this.actions.get(this.transition).getClip().duration)
        : this.actions.get(this.transition).getClip().duration;
      // Not one picture longer: the bones are at rest before each update, and the mixer writes only what has changed. A finished
      // clip that stands still would show him in his rest pose for a moment.
      if (this.elapsed >= maximum - .001) this.transition = null;
    }
    if (!this.transition) {
      const name = seated ? "seated" : moving ? back ? "walk" : speed < SLOW && Math.abs(turn) > .85
        ? turn > 0 ? "turnRight" : "turnLeft" : speed > 1.7 ? "run" : "walk"
        : Math.abs(turn) > .35 ? turn > 0 ? "turnRight" : "turnLeft" : "idle";
      this.play(name, ["sit", "stand"].includes(this.name) ? .3 : .18);
    }
    const action = this.actions.get(this.name);
    let longer = 1;
    if (["walk", "run"].includes(this.name)) {
      const recorded = this.receipt[this.name].speed_mps;
      if (!(recorded > 0)) throw new Error("Recorded locomotion has no measured ground speed");
      longer = this.name === "walk" ? Math.max(1, Math.min(LONGER, speed / recorded / BRISK)) : 1;
      action.setEffectiveTimeScale(Math.max(.15, speed / recorded / longer) * (back ? -1 : 1));
    }
    this.mixer.update(dt);
    this.lengthen(this.longer = THREE.MathUtils.damp(this.longer || 1, longer, 10, dt));
    this.elapsed += dt;
  }
  get status() {
    const action = this.actions.get(this.name);
    return { clip: this.name, time: action.time, duration: action.getClip().duration,
      playbackRate: action.timeScale, weights: [...this.actions].filter(([, a]) => a.isRunning() && a.getEffectiveWeight() > .001)
        .map(([name, a]) => ({ name, weight: a.getEffectiveWeight() })) };
  }
}
