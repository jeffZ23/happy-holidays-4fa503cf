import { $,prefs,notify } from './interface.js'
import { gift } from './gift.js'
import { planPrints,MAX_PHOTOS,fittedBox } from './layout.js'

const key='photos'
const ease='cubic-bezier(.2,.72,.18,1)'
// Published photos are encrypted; the key travels in the link after '#'.
const unlock=async blob=>{
  const raw=location.hash.slice(1).replace(/-/g,'+').replace(/_/g,'/')
  if(!raw)throw Error('Missing photo key.')
  const bytes=Uint8Array.from(atob(raw),c=>c.charCodeAt(0)),data=await blob.arrayBuffer()
  const secret=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt'])
  return new Blob([await crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(0,12)},secret,data.slice(12))],{type:'image/jpeg'})
}
const decode=async src=>{
  const img=new Image()
  img.decoding='async'
  img.src=src
  await img.decode()
  return img
}

// Use the original file for the lightbox. Only a small proxy is decoded on the tree.
async function prepare(file){
  if(!file || file.size>48*1024*1024)throw Error('Choose photos up to 48 MB each.')
  if(!/^image\/(jpe?g|pjpeg|png|webp|avif|gif|bmp|heic|heif|x-png)$/i.test(file.type))throw Error('Choose an image your browser can open.')
  const link=URL.createObjectURL(file)
  try{
    const original=await decode(link)
    const w=original.naturalWidth,h=original.naturalHeight
    if(!(w&&h))throw Error('Invalid photo dimensions.')
    const tile=document.createElement('canvas')
    const scale=Math.min(1,560/Math.max(w,h))
    tile.width=Math.max(1,Math.round(w*scale));tile.height=Math.max(1,Math.round(h*scale))
    const ctx=tile.getContext('2d')
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(original,0,0,tile.width,tile.height)
    const thumb=await new Promise(resolve=>tile.toBlob(resolve,'image/webp',.93))
    original.removeAttribute('src')
    if(!thumb)throw Error('Could not create a thumbnail.')
    return {file,thumb,ratio:w/h}
  }finally{URL.revokeObjectURL(link)}
}
const frameTransform=box=>`translate3d(${box.x-box.w/2}px,${box.y-box.h/2}px,0) rotate(${box.tilt}rad)`

export class Album {
  constructor(app) {
    this.app=app
    this.items=[]
    this.boxes=[]
    this.selected=null
    this.focused=false
    this.closing=false
    this.handHeld=false
    this.animation=null
    $('focus-veil').onclick=()=>this.close()
    $('return-photo').onclick=()=>this.close()
    $('enlarged').querySelector('img').onclick=()=>this.close()
    $('prev-photo').onclick=()=>this.step(-1)
    $('next-photo').onclick=()=>this.step(1)
    $('focus').addEventListener('keydown',e=>{
      if(e.key!=='Tab')return
      const buttons=[...$('focus').querySelectorAll('button:not([hidden])')]
      const index=buttons.indexOf(document.activeElement)
      buttons[(index+(e.shiftKey?-1:1)+buttons.length)%buttons.length].focus()
      e.preventDefault()
    })
  }
  async restore(){
    // Load in parallel, hang in the configured order; one bad file never blocks the rest.
    const loaded=await Promise.allSettled(gift.photos.slice(0,MAX_PHOTOS).map(async ({src,caption})=>{
      const response=await fetch(new URL('../'+src,import.meta.url))
      if(!response.ok)throw Error('Missing photo '+src)
      const blob=await response.blob()
      return {...await prepare(src.endsWith('.bin')?await unlock(blob):blob),caption}
    }))
    for(const {value,reason} of loaded)value?this.mount(value):console.error(reason)
    if(loaded.some(r=>r.status==='rejected'))notify(this.items.length?'有照片没加载出来，刷新一下试试。':'照片没打开，请用完整的链接再打开一次。')
  }
  mount(record){
    const url=URL.createObjectURL(record.thumb)
    const original=URL.createObjectURL(record.file)
    const el=document.createElement('button')
    el.className='print'
    el.style.opacity=0
    const img=new Image()
    img.src=url
    img.alt=''
    img.draggable=false
    el.append(img)
    const item={el,img,url,src:original,record,ratio:record.ratio}
    this.items.push(item)
    $('prints').append(el)
    el.onclick=()=>this.open(this.items.indexOf(item))
    this.relabel()
  }
  relabel(){
    this.items.forEach((p,i)=>p.el.setAttribute('aria-label','查看第 '+(i+1)+' 张照片'))
  }
  arrange(dt,state){
    if(!this.items.length){this.boxes=[];return}
    const boxes=this.boxes=planPrints(this.app.stage,this.items,state)
    boxes.forEach((box,i)=>{
      const {el}=this.items[i]
      const opacity=this.selected===i?0:box.opacity
      el.style.opacity=opacity
      el.inert=opacity<.92||state.opening||this.focused
      if(opacity===0)return
      if(Math.abs((this.items[i].renderWidth||0)-box.w)>.13){
        el.style.width=box.w+'px'
        el.style.height=box.h+'px'
        el.style.setProperty('--pad',box.pad+'px')
        this.items[i].renderWidth=box.w
      }
      el.style.transform=frameTransform(box)
      el.style.zIndex=String(150+Math.round(box.z*10))
    })
  }
  nearest(x,y){
    let best=-1,d=Infinity
    this.boxes.forEach((b,i)=>{
      if(b.opacity<.68)return
      const dist=Math.hypot(b.x-x,b.y-y)
      if(dist<d){best=i;d=dist}
    })
    return best
  }
  layoutFocus(){
    if(!this.focused || this.closing)return
    const photo=this.items[this.selected],frame=$('enlarged')
    const pad=Math.max(9,Math.min(19,innerWidth*.025))
    const small=innerHeight<500
    const {w,h}=fittedBox(photo.ratio,Math.min(innerWidth*.84,1200)-pad*2,
      Math.min(innerHeight*(small?.63:.724),innerHeight-151)-pad*2)
    const width=Math.max(w,Math.min(innerWidth*.42,196))+pad*2
    const height=h+2*pad+(small?23:38)
    this.focusBox={x:innerWidth/2,y:(innerHeight-(small?53:55))/2,w:width,h:height,tilt:-.018}
    frame.style.width=width+'px'
    frame.style.height=height+'px'
    frame.style.setProperty('--border',pad+'px')
    frame.style.setProperty('--foot',small?'23px':'38px')
    frame.style.transform=frameTransform(this.focusBox)
  }
  transformTo(box){
    const full=this.focusBox
    return `translate3d(${box.x-full.w/2}px,${box.y-full.h/2}px,0) rotate(${box.tilt}rad) scale(${box.w/full.w},${box.h/full.h})`
  }
  open(index,hold=false){
    if(index<0||index>=this.items.length||this.app.m.mode==='rise'||this.closing)return
    const isNew=!this.focused
    this.animation?.cancel()
    this.previousFocus=isNew?document.activeElement:this.previousFocus
    this.selected=index
    this.handHeld=hold
    this.focused=true
    const item=this.items[index],frame=$('enlarged')
    const focus=$('focus')
    this.layoutFocus()
    const image=frame.querySelector('img')
    image.src=item.url
    decode(item.src).then(img=>{
      if(this.selected===index&&this.focused)image.src=img.src
    }).catch(()=>notify('大图没加载出来，先看小图。'))
    const caption=frame.querySelector('figcaption')
    caption.textContent=item.record.caption||''
    $('universe').inert=true
    $('next-photo').hidden=$('prev-photo').hidden=this.items.length===1
    focus.hidden=false
    focus.classList.remove('leaving')
    document.body.classList.add('focus-mode')
    $('return-photo').focus({preventScroll:true})
    const box=this.boxes[index]??this.focusBox
    const start=isNew?this.transformTo(box):frameTransform({...this.focusBox,x:this.focusBox.x+40})
    this.animation=frame.animate([{transform:start,opacity:isNew?1:.23},{transform:frameTransform(this.focusBox),opacity:1}],
      {easing:ease,duration:prefs.reduced?1:isNew?680:380})
    this.app.audio?.effect('photo')
  }
  step(delta){
    if(this.items.length>1&&!this.closing)this.open((this.selected+delta+this.items.length)%this.items.length,this.handHeld)
  }
  close(){
    if(!this.focused||this.closing)return
    this.closing=true
    this.handHeld=false
    const box=this.boxes[this.selected]??this.focusBox
    const focus=$('focus'),frame=$('enlarged')
    const from=getComputedStyle(frame).transform
    this.animation?.cancel()
    document.body.classList.remove('focus-mode')
    focus.classList.add('leaving')
    this.app.audio?.effect('return')
    this.animation=frame.animate([{transform:from},{transform:this.transformTo(box)}],
      {easing:ease,duration:prefs.reduced?1:520,fill:'forwards'})
    this.animation.onfinish=()=>{
      focus.hidden=true
      frame.querySelector('img').removeAttribute('src')
      this.animation.cancel()
      this.animation=null
      this.focused=this.closing=false
      $('universe').inert=false
      this.selected=null
      if(this.previousFocus?.isConnected)this.previousFocus.focus({preventScroll:true})
      else $('winter').focus({preventScroll:true})
    }
  }
}
