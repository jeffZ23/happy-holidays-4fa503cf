// People swipe, bring the hand back, and swipe again. Only the swipe should count.
// The first movement picks a direction; travel back to where it began is free, and
// only going clearly past that point turns into a movement the other way.
export class Clutch{
  constructor({dead,margin,rest=900}){Object.assign(this,{dead,margin,rest});this.reset()}
  reset(){this.dir=0;this.home=this.last=null;this.still=null}
  begin(v){this.dir=0;this.home=v;this.returning=false}
  // Returns how far the scene should follow, zero while the hand is coming back.
  step(v,at){
    if(this.home===null){this.begin(v);this.last=v;this.still={v,at};return 0}
    const from=this.last
    this.last=v
    if(Math.abs(v-this.still.v)>this.dead)this.still={v,at}
    else if(at-this.still.at>this.rest)this.relax(v)
    if(!this.dir){
      if(Math.abs(v-this.home)<this.dead)return 0
      return this.lock(Math.sign(v-this.home),this.home,v)
    }
    const d=this.dir,p=v*d
    if(p<this.home*d-this.margin){
      // Past the starting point: a real move the other way. Its own way back is just as free.
      const past=this.home-d*this.margin
      return this.lock(-d,this.far,v,past)
    }
    if(this.returning){
      if(p<this.back*d)this.back=v
      if(p<=this.back*d+this.dead)return 0
      if(this.back*d<this.home*d)this.home=this.back
      this.returning=false
      this.far=v
      return v-this.back
    }
    if(p<this.far*d-this.dead){this.returning=true;this.back=v;return 0}
    if(p<=this.far*d)return 0
    const step=v-this.far
    this.far=v
    return step
  }
  lock(dir,home,v,from=home){
    this.dir=dir;this.home=home;this.far=v;this.returning=false
    return v-from
  }
  // After a pause back at the starting point, either direction is open again.
  relax(v){
    if(!this.dir||v*this.dir<this.home*this.dir+this.dead*2)this.begin(v)
  }
}
