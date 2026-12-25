import { songs } from './scores.js'
import { Player } from './player.js'
import { warmup } from './instruments.js'
import { $,prefs,persist,notify } from './interface.js'

export class Soundtrack extends Player {
  constructor(){
    super(prefs,()=>this.paint(),notify)
    this.file=null
  }
  async init(){
    warmup()
    if(!songs.some(s=>s.id===prefs.track) && prefs.track!=='local')prefs.track='wish'
    if(prefs.track==='local')prefs.track='wish'
    this.paint()
  }
  get list(){return songs}
  get now(){
    const id=this.channel?.id??(this.paused?this.pausedId:this.intro?'dawn':prefs.track)
    return this.list.find(s=>s.id===id)||songs[0]
  }
  paint(){
    const live=this.active&&prefs.music
    $('music').classList.toggle('playing',live)
    $('music').classList.toggle('off',!prefs.music)
    $('music').setAttribute('aria-pressed',String(prefs.music))
  }
  toggle(){
    prefs.music=!prefs.music
    if(prefs.music&&!this.active)this.resume()
    this.update()
    persist()
  }
}
