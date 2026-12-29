import * as THREE from "three";

export class RecordedMotion {
  constructor(model, clips, receipt) {
    this.mixer = new THREE.AnimationMixer(model);
    const rise=clips.find(clip=>clip.name==="sit")?.clone();
    if(!rise)throw new Error("Missing recorded sitting motion");
    rise.name="stand";
    for(const track of rise.tracks){
      const times=track.times.slice(),values=track.values.slice(),size=track.getValueSize();
      for(let i=0;i<times.length;i++){
        const source=times.length-1-i;
        track.times[i]=rise.duration-times[source];
        for(let component=0;component<size;component++)track.values[i*size+component]=values[source*size+component];
      }
    }
    this.actions = new Map([...clips.filter(clip=>clip.name!=="stand"),rise].map(clip => [clip.name, this.mixer.clipAction(clip)]));
    this.receipt = receipt.clips;
    for (const name of ["idle", "walk", "run", "start", "stop", "sit", "seated", "stand", "turnLeft", "turnRight"]) {
      if (!this.actions.has(name)) throw new Error("Missing recorded visitor motion: " + name);
    }
    this.name = null;
    this.elapsed = 0;
    this.wasMoving = false;
    this.wasSeated = false;
    this.transition = null;
    this.play("idle", .01);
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
      this.play(this.transition, .2, true);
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
        ? Math.min(.4, this.actions.get(this.transition).getClip().duration)
        : this.actions.get(this.transition).getClip().duration;
      if (this.elapsed >= maximum) this.transition = null;
    }
    if (!this.transition) {
      const name = seated ? "seated" : moving ? back ? "walk" : speed < 1.8 && Math.abs(turn) > .85
        ? turn > 0 ? "turnRight" : "turnLeft" : speed > 1.7 ? "run" : "walk"
        : Math.abs(turn) > .35 ? turn > 0 ? "turnRight" : "turnLeft" : "idle";
      this.play(name);
    }
    const action = this.actions.get(this.name);
    if (["walk", "run"].includes(this.name)) {
      const recorded = this.receipt[this.name].speed_mps;
      if (!(recorded > 0)) throw new Error("Recorded locomotion has no measured ground speed");
      action.setEffectiveTimeScale(Math.max(.15, speed / recorded) * (back ? -1 : 1));
    }
    this.mixer.update(dt);
    this.elapsed += dt;
  }
  get status() {
    const action = this.actions.get(this.name);
    return { clip: this.name, time: action.time, duration: action.getClip().duration,
      playbackRate: action.timeScale, weights: [...this.actions].filter(([, a]) => a.isRunning() && a.getEffectiveWeight() > .001)
        .map(([name, a]) => ({ name, weight: a.getEffectiveWeight() })) };
  }
}
