import { mountIcons } from './icons.js'
import { tuning,gain } from './tuning.js'
import { gift } from './gift.js'
export const $=id=>document.getElementById(id)
const storageKey='christmas-gift.settings.v1'
const defaults={
  name:gift.to,wish:gift.wish,volume:.66,music:true,fx:true,track:'wish',
  look:'silver',rotationGain:tuning.rotationGain.initial,spreadGain:tuning.spreadGain.initial,
  showCamera:true, auto:true, fireworks:true, reduced:matchMedia('(prefers-reduced-motion: reduce)').matches
}
function settings() {
  try {
    const read=JSON.parse(localStorage.getItem(storageKey))
    const parsed={...defaults}
    if (read && typeof read==='object') {
      for(const [k,v] of Object.entries(defaults))if(typeof read[k]===typeof v)parsed[k]=read[k]
    }
    parsed.name=gift.to
    parsed.wish=gift.wish
    parsed.volume=Math.max(0,Math.min(1,parsed.volume))
    parsed.look=parsed.look==='joy'?'joy':'silver'
    for(const key of Object.keys(tuning))parsed[key]=gain(key,parsed[key])
    return parsed
  } catch { return {...defaults} }
}
export const prefs=settings()
export function persist() {
  try { localStorage.setItem(storageKey,JSON.stringify(prefs)) }
  catch { notify('设置只在这次打开时有效。') }
}
let toastTimer
export function notify(msg,duration=2400) {
  const toast=$('notice')
  if($('sheet').open)$('sheet').append(toast)
  else document.body.append(toast)
  toast.textContent=msg
  toast.hidden=false
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>toast.hidden=true,duration)
}
export const sheet={
  el:$('sheet'),
  inside:$('inside'),
  get open(){return this.el.open},
  show(title,body,key=''){
    this.el.dataset.page=key
    $('sheet-title').textContent=title
    this.inside.innerHTML=body
    mountIcons(this.inside)
    if(!this.open)this.el.showModal()
    this.inside.scrollTop=0
  },
  hide(){this.el.close()}
}
$('dismiss').onclick=()=>sheet.hide()
sheet.el.addEventListener('click',e=>{if(e.target===sheet.el)sheet.hide()})
sheet.el.addEventListener('close',()=>{
  document.body.append($('notice'))
  sheet.inside.replaceChildren()
  sheet.el.removeAttribute('data-page')
})

export function writeGreeting(wish=prefs.wish,name=prefs.name) {
  const title=$('wish'),sign=$('name').querySelector('span')
  title.textContent=wish
  sign.textContent=name
  title.classList.toggle('han',/[\u3040-\u9fff]/.test(wish))
  title.removeAttribute('style')
  sign.removeAttribute('style')
  const rect=title.getBoundingClientRect()
  const compact=innerHeight<=505&&innerWidth/innerHeight>=1.3
  const max=innerWidth*(compact?.42:.925)
  if(rect.width>max)title.style.fontSize=(parseFloat(getComputedStyle(title).fontSize)*max/rect.width)+'px'
  const signW=sign.getBoundingClientRect().width
  const labelMax=innerWidth*(compact?.28:.44)
  if(signW>labelMax)sign.style.fontSize=(parseFloat(getComputedStyle(sign).fontSize)*labelMax/signW)+'px'
}
export function reflectLook(){
  document.body.dataset.look=prefs.look
  for(const button of document.querySelectorAll('button[data-look]')){
    button.setAttribute('aria-pressed',button.dataset.look===prefs.look)
  }
}

