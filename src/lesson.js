// Opening lesson: one starlit hand acts out each move, so nothing has to be read twice.
import { $ } from './interface.js'

const open=[[.5,.95],[.36,.86],[.25,.74],[.17,.64],[.1,.55],[.36,.54],[.32,.37],[.3,.26],[.28,.16],
  [.48,.51],[.47,.32],[.465,.2],[.46,.09],[.59,.54],[.61,.36],[.62,.25],[.63,.15],[.69,.61],[.74,.47],[.77,.38],[.8,.3]]
const change=(edits)=>open.map((p,i)=>edits[i]??p)
const fist=change({2:[.29,.75],3:[.33,.67],4:[.44,.67],6:[.35,.44],7:[.37,.55],8:[.39,.63],10:[.47,.41],11:[.48,.54],12:[.485,.63],
  14:[.595,.44],15:[.585,.56],16:[.575,.64],18:[.695,.52],19:[.675,.61],20:[.655,.67]})
const pinch=change({3:[.18,.65],4:[.17,.555],6:[.28,.41],7:[.2,.43],8:[.165,.53]})
const bones=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[9,10],[10,11],[11,12],[13,14],[14,15],[15,16],[0,17],[17,18],[18,19],[19,20],[5,9],[9,13],[13,17]]
const palm=[0,1,5,9,13,17]
const ease=t=>t*t*(3-2*t)
const wave=t=>.5-.5*Math.cos(t*Math.PI*2)
// Rest, move, rest, return: easier to copy than a constant swing.
const beat=t=>t<.2?0:t<.42?ease((t-.2)/.22):t<.68?1:t<.9?1-ease((t-.68)/.22):0

const steps=[
  {text:'握拳是树，张开手就散成星星',draw:(d,t)=>d.hand(fist,open,beat(t))},
  {text:'手左右移，树跟着转',draw:(d,t)=>d.hand(open,open,0,Math.sin(t*Math.PI*2)*.15,.76)},
  {text:'两只手拉开，凑近看',draw:(d,t)=>{const x=.19+.09*wave(t);d.hand(open,open,0,-x,.44);d.hand(open,open,0,x,.44,true)}},
  {text:'捏一下，拿起一张照片',draw:(d,t)=>{const k=beat(t);d.photo(k);d.hand(open,pinch,Math.min(1,k*1.6),.06)}}
]
const LENGTH=3600

class Pen{
  constructor(canvas){
    this.size=320
    this.canvas=canvas
    const dpr=Math.min(devicePixelRatio||1,3)
    canvas.width=canvas.height=this.size*dpr
    this.layer=document.createElement('canvas')
    this.layer.width=this.layer.height=canvas.width
    this.ctx=canvas.getContext('2d')
    this.soft=this.layer.getContext('2d')
    this.ctx.scale(dpr,dpr)
    this.soft.scale(dpr,dpr)
  }
  clear(alpha){
    this.ctx.globalAlpha=1
    this.ctx.clearRect(0,0,this.size,this.size)
    this.alpha=alpha
  }
  hand(a,b,k,dx=0,scale=.86,flip=false){
    const s=this.size
    const pts=a.map(([x,y],i)=>{
      x+=(b[i][0]-x)*k;y+=(b[i][1]-y)*k
      return [(.5+dx+(flip?-1:1)*(x-.5)*scale)*s,(.52+(y-.52)*scale)*s]
    })
    // The body is painted opaque on its own layer, then faded once, so joints never show.
    const g=this.soft
    g.clearRect(0,0,s,s)
    g.fillStyle=g.strokeStyle='#bcd8ff'
    g.lineCap=g.lineJoin='round'
    g.lineWidth=.094*s*scale
    g.beginPath()
    for(const [i,j] of bones){g.moveTo(...pts[i]);g.lineTo(...pts[j])}
    g.stroke()
    g.beginPath()
    palm.forEach((i,n)=>n?g.lineTo(...pts[i]):g.moveTo(...pts[i]))
    g.closePath();g.fill();g.stroke()
    const c=this.ctx
    c.globalAlpha=.2*this.alpha
    c.drawImage(this.layer,0,0,s,s)
    c.globalAlpha=.5*this.alpha
    c.strokeStyle='#dcebff';c.lineWidth=1
    c.beginPath()
    for(const [i,j] of bones){c.moveTo(...pts[i]);c.lineTo(...pts[j])}
    c.stroke()
    c.globalAlpha=this.alpha
    c.fillStyle='#fff';c.shadowColor='#8fc0ff';c.shadowBlur=12
    pts.forEach(([x,y],i)=>{
      c.beginPath();c.arc(x,y,(i%4===0&&i?3.6:2.1)*Math.sqrt(scale),0,7);c.fill()
    })
    c.shadowBlur=0
  }
  photo(k){
    const c=this.ctx,s=this.size
    c.save()
    c.globalAlpha=this.alpha*(.45+.55*k)
    c.translate(s*(.2-.02*k),s*(.68-.2*k))
    c.rotate(-.09)
    c.scale(.8+.35*k,.8+.35*k)
    c.fillStyle='#fff6e2';c.fillRect(-31,-34,62,74)
    c.fillStyle='#2b4d7e';c.fillRect(-26,-29,52,52)
    c.restore()
  }
}

export function lesson(onStart){
  const host=$('lesson'),caption=$('lesson-text'),marks=[...$('lesson-marks').children]
  const pen=new Pen($('lesson-hand'))
  let index=-1,began=0,raf=0
  const show=(i,now)=>{
    index=i;began=now
    caption.textContent=steps[i].text
    marks.forEach((m,n)=>m.classList.toggle('on',n===i))
  }
  const frame=now=>{
    raf=requestAnimationFrame(frame)
    if(index<0||now-began>LENGTH)show((index+1)%steps.length,now)
    const t=Math.max(0,(now-began)/LENGTH)
    const alpha=Math.min(1,t/.08,(1-t)/.08)
    pen.clear(Math.max(0,alpha))
    caption.style.opacity=pen.alpha
    steps[index].draw(pen,t)
  }
  const close=()=>{
    cancelAnimationFrame(raf)
    raf=0;index=-1
    host.hidden=true
    document.body.classList.remove('learning')
    $('universe').inert=false
  }
  $('lesson-hand').onclick=()=>show((index+1)%steps.length,performance.now())
  $('lesson-start').onclick=()=>{close();onStart(true)}
  $('lesson-touch').onclick=()=>{close();onStart(false)}
  return ()=>{
    if(raf)return
    host.hidden=false
    document.body.classList.add('learning')
    $('universe').inert=true
    raf=requestAnimationFrame(frame)
    $('lesson-start').focus({preventScroll:true})
  }
}
