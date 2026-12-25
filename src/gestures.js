import {clamp,mix} from './motion.js'
import {gain} from './tuning.js'
import {Clutch} from './clutch.js'
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const norm=(a,b,c)=>{
  const ax=a.x-b.x,ay=a.y-b.y
  const bx=c.x-b.x,by=c.y-b.y
  return (ax*bx+ay*by)/Math.max(.000001,Math.hypot(ax,ay)*Math.hypot(bx,by))
}
function avg(points,ids) {
  const x=ids.reduce((a,i)=>a+points[i].x,0)/ids.length
  const y=ids.reduce((a,i)=>a+points[i].y,0)/ids.length
  return {x,y}
}

// Project each fingertip onto its own wrist–knuckle axis. This is continuous
// even when a finger passes through the palm in the 2-D camera projection.
// Normalised z has the same units as x. The thumb stays free to pinch.
function aperture(p) {
  const span=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
  const wrist=p[0]
  const size=Math.max(.001,.52*span(wrist,p[9])+.48*span(p[5],p[17]))
  let sum=0
  for(const [base,relativeLength] of [[5,1],[9,1.09],[13,.99],[17,.79]]){
    const root=p[base],joint=p[base+2],tip=p[base+3]
    const axis=span(wrist,root)
    const along=end=>((end.x-root.x)*(root.x-wrist.x)+(end.y-root.y)*(root.y-wrist.y)
      +(end.z-root.z)*(root.z-wrist.z))/Math.max(.001,axis)
    const reach=(.72*along(tip)+.13*along(joint)+.15*(span(tip,wrist)-axis))/(relativeLength*size)
    sum+=clamp((reach+.135)/.905)
  }
  return clamp((sum/4-.035)/.93)
}

export function describe(landmarks,aspect=4/3){
  const p=landmarks.map(({x,y,z=0})=>({x:x*aspect,y,z:z*aspect}))
  const axis=distance(p[0],p[9])
  const width=distance(p[5],p[17])
  const size=Math.max(.0001,.48*width+.52*axis)
  const center=avg(p,[0,5,9,13,17])
  const pinch=avg(p,[4,8])
  let open=0,closed=0
  for(const i of [5,9,13,17]){
    const d0=distance(p[i+3],p[0])/size
    const d1=distance(p[i+1],p[0])/size
    const bend=norm(p[i],p[i+1],p[i+3])
    if(d0>d1+.12&&bend<-.48)open++
    if(d0<d1+.012 || bend>.07)closed++
  }
  const gap=distance(p[4],p[8])/size
  const reach=distance(pinch,p[0])/size
  const palmToTip=distance(pinch,center)/size
  const fist=closed>=3&&open===0&&gap<.82
  const canPinch=(!fist || (reach>1.46&&palmToTip>.86))&&reach>.86&&palmToTip>.39
  return {
    x:1-center.x/aspect, y:center.y, size,
    px:1-pinch.x/aspect,py:pinch.y, gap, open,closed,openness:aperture(p),
    fist,palm:open>=3&&closed===0&&gap>.5,
    canPinch,pinching:canPinch&&gap<.29
  }
}
export const bones=[[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],[9,13,14,15,16],[13,17,18,19,20],[17,0]]

// Intent has to survive both multiple observations and a real-time interval.
// A second, wider pinch threshold prevents a held picture from flickering.
export class GestureState {
  constructor(){
    this.swing=new Clutch({dead:.022,margin:.07})
    this.stretch=new Clutch({dead:.09,margin:.17})
    this.reset()
  }
  reset(){
    this.sx=null
    this.px=null
    this.py=null
    this.lastSeen=-Infinity
    this.candidate=''
    this.started=0
    this.frames=0
    this.pose=''
    this.held=false
    this.touching=false
    this.reference=null
    this.filtered=0
    this.suppressUntil=-Infinity
    this.lastTime=0
    this.missingAt=null
    this.muted=false      // an open palm left over from a photo or a zoom is not a request to scatter
    this.swing.reset()
    this.stretch.reset()
  }
  update(landmarks,at,aspect=4/3,zoom=1,tuning={}) {
    const out={action:null,rotate:0,scale:null,spread:null,aim:null,status:'把手举到镜头前'}
    const hands=landmarks.filter(hand=>hand?.length===21&&hand.every(p=>p&&Number.isFinite(p.x)&&
      Number.isFinite(p.y)&&Number.isFinite(p.z??0))).map(hand=>describe(hand,aspect)).filter(h=>h.size>.041)
    const dt=clamp((at-this.lastTime)/1000,.012,.18)
    this.lastTime=at
    if(!hands.length){
      this.candidate=''
      if(at-this.lastSeen>155){this.sx=null;this.swing.reset()}
      if(at-this.lastSeen>335){
        if(this.held)out.action='release'
        this.reset()
      }else out.status='看到你的手了'
      return out
    }
    this.lastSeen=at
    if(hands.length===2){
      if(this.held)out.action='release'
      this.held=this.touching=false
      this.candidate=this.pose=''
      this.sx=null
      this.swing.reset()
      this.muted=true
      const separation=Math.hypot((hands[0].x-hands[1].x)*aspect,hands[0].y-hands[1].y)
      if(!this.reference||this.missingAt!==null&&at-this.missingAt>225){
        this.reference={zoom}
        this.filtered=separation
        this.stretch.reset()
      }
      this.missingAt=null
      this.filtered=mix(this.filtered,separation,1-Math.exp(-dt*11.5))
      // Clamp as it accumulates, so the next stroke responds at once from either limit.
      const stretch=this.stretch.step(Math.log(Math.max(this.filtered,.125)),at)
      out.scale=this.reference.zoom=clamp(this.reference.zoom*Math.exp(.84*stretch),.68,1.74)
      out.status='缩放中'
      this.suppressUntil=at+240
      return out
    }
    if(this.reference){
      this.missingAt??=at
      if(at-this.missingAt<205){out.status='缩放中';return out}
      this.reference=null
    }
    const h=hands[0]
    const factor=1-Math.exp(-dt*13)
    const delta=this.sx==null?0:h.x-this.sx
    this.sx=this.sx==null?h.x:mix(this.sx,h.x,factor)
    this.px=this.px==null?h.px:mix(this.px,h.px,factor)
    this.py=this.py==null?h.py:mix(this.py,h.py,factor)
    const near=h.canPinch && h.gap<(this.touching?.465:.29)
    this.touching=near
    if(at<this.suppressUntil){out.status='看到你的手了';return out}
    out.aim={x:clamp((this.px-.5)*1.34+.5),y:clamp((this.py-.5)*1.28+.5)}
    const pose=near?'pinch':this.held?'release':h.fist||h.openness<.1?'fist':h.palm||h.openness>.86&&h.gap>.4?'palm':'move'
    if(pose!==this.candidate){this.candidate=pose;this.started=at;this.frames=1}
    else this.frames++
    const holdMs={pinch:98,release:108,palm:176,fist:154,move:134}[pose]
    if(this.frames>=3 && at-this.started>=holdMs && this.pose!==pose){
      this.pose=pose
      if(pose==='pinch'){this.held=true;out.action='grab'}
      if(pose==='release'){
        this.held=false
        this.suppressUntil=at+245
        this.muted=true
        out.action='release'
      }
      if(pose==='palm')out.action='scatter'
      if(pose==='fist')out.action='gather'
    }
    if(this.pose==='fist'||this.pose==='move')this.muted=false
    if(near||this.held||out.action==='release')this.swing.reset()
    else if(Math.abs(delta)>=.26)this.swing.reset()   // tracking jumped to another hand
    else{
      const swing=this.swing.step(this.sx,at)
      if(swing){
        out.rotate=clamp(swing*5.45,-.24,.24)*gain('rotationGain',tuning.rotationGain)
      }
      // Only a clear, settled fist or open palm changes the tree. A hand that relaxes
      // halfway, or changes shape in mid-swipe, leaves it as it is.
      if(at-this.swing.still.at>240&&!this.muted)out.spread=this.pose==='palm'?1:this.pose==='fist'?0:null
    }
    out.status= this.held?'拿着照片':near?'捏合拿起照片':Math.abs(out.rotate)>.043?'旋转中':
      out.spread===0?'握拳 · 聚拢':out.spread===1?'张开 · 散开':'看到你的手了'
    return out
  }
}
