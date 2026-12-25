import { $,prefs } from './interface.js'
import { GestureState } from './gestures.js'
import { paintPreview } from './camera-preview.js'
import { VideoReader } from './camera.js'

export function reason(error){
  if(['NotAllowedError','SecurityError'].includes(error?.name))return '要用手势玩，需要允许使用摄像头。请在浏览器设置里允许后再点一次。'
  if(['DevicesNotFoundError','NotFoundError','OverconstrainedError'].includes(error?.name))return '这里打不开摄像头。请把链接复制到手机的 Safari 或 Chrome 里打开。'
  if(error?.name==='NotReadableError')return '摄像头可能被别的应用占用了，关掉后再试。'
  return '手势没能启动，请检查网络后再点一次。'
}
export class Hands {
  constructor(app){
    this.app=app
    this.state=new GestureState()
    this.pad=$('tracker').querySelector('canvas')
    this.bar=$('aperture').querySelector('i')
    this.ctx=this.pad.getContext('2d')
    this.busy=false
    this.active=false
    this.seq=0
    this.currentTarget=-1
  }
  // Resolves as soon as the camera answers, with a message if it could not be opened.
  // The model keeps loading behind the tree.
  async start(){
    const attempt=++this.seq
    this.busy=true
    let stream
    try{
      if(!navigator.mediaDevices?.getUserMedia)throw new DOMException('','NotFoundError')
      stream=await navigator.mediaDevices.getUserMedia({
        video:{facingMode:{ideal:'user'},width:{ideal:640},height:{ideal:480},frameRate:{ideal:24,max:30}},
        audio:false
      })
    }catch(e){
      if(attempt===this.seq)this.stop()
      return reason(e)
    }
    if(attempt!==this.seq||document.hidden){
      stream.getTracks().forEach(t=>t.stop())
      if(attempt===this.seq)this.stop()
      return '请再点一次。'
    }
    $('tracker').hidden=false
    $('recognition').textContent='马上就好…'
    this.track(stream,attempt)
    return ''
  }
  async track(stream,attempt){
    try{
      this.reader=new VideoReader((...params)=>this.detect(...params),()=>{
        if(attempt!==this.seq)return
        this.stop()
        this.app.askCamera('摄像头断开了，请再点一次。')
      },()=>{
        if(this.active&&prefs.showCamera)this.refreshPreview()
      })
      await this.reader.connect(stream)
      if(attempt!==this.seq)return
      this.busy=false
      this.active=true
      this.state.reset()
      this.refreshPreview()
      $('recognition').textContent='把手举到镜头前'
    }catch(e){
      stream.getTracks().forEach(t=>t.stop())
      if(attempt!==this.seq)return
      this.stop()
      this.app.askCamera(reason(e))
    }
  }
  stop(){
    this.seq++
    this.busy=this.active=false
    this.reader?.stop()
    this.reader=null
    this.state.reset()
    this.highlight(-1)
    $('tracker').hidden=true
    this.refreshPreview()
    $('recognition').textContent='把手举到镜头前'
    this.bar.style.transform='scaleX(0)'
    $('cursor').hidden=true
    if(this.app.album?.handHeld)this.app.album.close()
  }
  highlight(index){
    if(this.currentTarget===index)return
    this.currentTarget=index
    this.app.album?.items.forEach(({el},i)=>el.classList.toggle('target',i===index))
  }
  detect(points,at,aspect){
    if(!this.active)return
    if(!prefs.showCamera)this.refreshPreview(points)
    const {m,album,focused}=this.app
    const cursor=$('cursor')
    if(!$('lesson').hidden||m.mode==='rise'||(focused&&!album.handHeld)){
      this.state.reset()
      cursor.hidden=true
      this.highlight(-1)
      $('recognition').textContent='稍等…'
      return
    }
    const result=this.state.update(points,at,aspect,m.targetZoom,prefs)
    $('recognition').textContent=result.status
    const {action,rotate,scale,aim}=result
    if(action==='release'&&album?.handHeld)album.close()
    if(focused){cursor.hidden=true;return}
    if(!m.engaged){
      if(rotate)m.rotate(rotate)
      if(scale!=null)m.magnify(scale)
      if(result.spread!=null&&result.spread!==m.targetSpread)this.app.scatter(result.spread===1)
    }
    this.bar.style.transform='scaleX('+m.targetSpread+')'
    if(!aim){
      cursor.hidden=true
      this.highlight(-1)
      return
    }
    const x=aim.x*innerWidth,y=aim.y*innerHeight
    cursor.hidden=false
    cursor.style.transform=`translate3d(${x}px,${y}px,0)`
    cursor.classList.toggle('pinch',this.state.touching)
    const index=album?.nearest(x,y)??-1
    this.highlight(index)
    if(action==='grab'){
      if(index>=0)album.open(index,true)
    }
  }
  refreshPreview(points=[]){
    if(!this.active){
      this.ctx.clearRect(0,0,this.pad.width,this.pad.height)
      return
    }
    paintPreview(this.ctx,this.reader?.video,prefs.showCamera?null:points)
  }
}
