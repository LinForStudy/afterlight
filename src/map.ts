import { Application, Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js'
import { CAMP, SIZE, TILE, inside, type Point, type World, type Zone } from './game/world'
import { residentSheet, paintWorld } from './pixels'

import type { Weather } from './game/events'

type Actor = { sprite:Sprite; frames:Texture[][]; x:number; y:number; direction:number; gait:number }
type Selection = { start: Point; end: Point }
export async function mountMap(host: HTMLElement, onSelect: (selection: Selection) => void, benchmark=false) {
  const app = new Application()
  await app.init({ resizeTo: host, preference: 'webgl', background: 0x4d5942, antialias: false })
  host.appendChild(app.canvas)
  const scene = new Container(), terrain = new Sprite(), marks = new Graphics(), people = new Container(), overlay = new Graphics()
  const atmosphere = new Graphics()
  app.stage.addChild(scene,atmosphere)
  let climate:Weather='sun'
  let minute=480
  let effectTime=0
  let running=true
  let lastAtmosphere=''
  scene.addChild(terrain, marks, people, overlay)
  const portraits = new Map<number, Actor>()
  let renderMs=0, renderFrames=0, measuredFps=0
  const frameTimes:number[]=[]
  let sampleMs=0
  document.addEventListener('visibilitychange',clearBenchmark)
  function clearBenchmark() { frameTimes.length=0; sampleMs=0 }
  function recordFrame(ms:number) {
    if (!benchmark || document.hidden || ms<=0 || ms>1000) return
    frameTimes.push(ms)
    sampleMs+=ms
    while (sampleMs>12000 && frameTimes.length>1) sampleMs-=frameTimes.shift()!
  }
  function retire(actor:Actor) {
    people.removeChild(actor.sprite)
    actor.sprite.destroy()
    for(const row of actor.frames) for(const frame of row) frame.destroy()
    actor.frames[0][0].source.destroy()
  }
  let scale = 1
  let grid = false
  let zone: Zone | 'inspect' = 'inspect'
  let selected: Point | undefined
  let tiles: World['tiles'] = []
  let drag: { x: number; y: number; start: Point; pan: boolean; moved: boolean } | undefined
  const point = (x: number, y: number) => ({
    x: Math.floor((x-scene.x)/scale/TILE), y: Math.floor((y-scene.y)/scale/TILE),
  })
  const local = (e: MouseEvent) => {
    const rect = app.canvas.getBoundingClientRect()
    return { x: e.clientX-rect.left, y: e.clientY-rect.top }
  }
  function center(p: Point) {
    scene.position.set(host.clientWidth/2-(p.x+.5)*TILE*scale, host.clientHeight/2-(p.y+.5)*TILE*scale)
  }
  function decorate() {
    marks.clear()
    if (grid) {
      for (let n=0;n<=SIZE;n++) marks.moveTo(n*TILE,0).lineTo(n*TILE,SIZE*TILE)
        .moveTo(0,n*TILE).lineTo(SIZE*TILE,n*TILE)
      marks.stroke({color:0x151b17,alpha:.3,width:1})
    }
    for (const tile of tiles) {
      if (tile.zone === 'none') continue
      marks.rect(tile.x*TILE,tile.y*TILE,TILE,TILE).fill({color:tile.zone === 'gather' ? 0xe9b758 : tile.zone==='farm' ? 0xa3cf73 : 0xcf624e,alpha:.35})
    }
  }
  function outline(a?: Point,b = a) {
    overlay.clear()
    if (!a || !b) return
    overlay.rect(Math.min(a.x,b.x)*TILE,Math.min(a.y,b.y)*TILE,
      (Math.abs(a.x-b.x)+1)*TILE,(Math.abs(a.y-b.y)+1)*TILE)
      .fill({ color:0xffca73, alpha:.12 }).stroke({ color:0xffdd94,width:2 })
  }
  app.canvas.oncontextmenu = e => e.preventDefault()
  app.canvas.onpointerdown = e => {
    if (e.button !== 0 && e.button !== 1 && e.button !== 2) return
    const { x,y } = local(e)
    drag = { x,y,start:point(x,y),pan:e.button !== 0 || zone === 'inspect',moved:false }
    app.canvas.setPointerCapture(e.pointerId)
  }
  app.canvas.onpointermove = e => {
    if (!drag) return
    const { x,y } = local(e)
    if (Math.hypot(x-drag.x,y-drag.y)>3) drag.moved = true
    if (drag.pan && drag.moved) {
      scene.x += x-drag.x
      scene.y += y-drag.y
      drag.x = x
      drag.y = y
    } else if (!drag.pan) outline(drag.start,point(x,y))
  }
  app.canvas.onpointerup = e => {
    if (!drag) return
    const { x,y } = local(e)
    const end = point(x,y)
    const start = drag.start
    if ((!drag.pan || !drag.moved && e.button === 0) && inside(end.x,end.y) && inside(start.x,start.y)) {
      selected = end
      onSelect({ start,end })
    }
    drag = undefined
    outline(selected)
  }
  app.canvas.onpointercancel = () => { drag = undefined; outline(selected) }
  app.canvas.addEventListener('wheel', e => {
    e.preventDefault()
    const { x,y } = local(e)
    const next = Math.max(.38, Math.min(2.5, scale * (e.deltaY < 0 ? 1.12 : .89)))
    scene.position.set(x-(x-scene.x)*next/scale,y-(y-scene.y)*next/scale)
    scale = next
    scene.scale.set(scale)
  }, { passive:false })
  app.ticker.add(() => {
    const width=app.screen.width,height=app.screen.height
    const hour=minute/60
    const moving=climate==='rain' || climate==='cold'
    if (moving && running) effectTime+=app.ticker.deltaMS
    const state=[width,height,hour<6 || hour>=19,climate,moving?Math.floor(effectTime/34):0].join('/')
    if (lastAtmosphere!==state) {
      lastAtmosphere=state
      atmosphere.clear()
    if (hour<6 || hour>=19) atmosphere.rect(0,0,width,height).fill({color:0x131c39,alpha:.25})
    const climateTint={sun:0,cloud:0x435067,rain:0x335275,cold:0xa9cdea,heat:0xa36c3b}[climate]
    if (climateTint) atmosphere.rect(0,0,width,height).fill({color:climateTint,alpha:.14})
    if (climate==='rain' || climate==='cold') {
      const rain=climate==='rain'
      for(let i=0;i<36;i++) {
        const x=(i*179+effectTime*(rain?.12:.025))%width
        const y=(i*137+effectTime*(rain?.42:.09))%height
        atmosphere.rect(x,y,rain?1:2,rain?9:2)
      }
      atmosphere.fill({color:0xd7edf5,alpha:rain?.4:.56})
    }
    }
    const ratio = Math.min(1,app.ticker.deltaMS/85)
    recordFrame(app.ticker.elapsedMS)
    renderMs+=app.ticker.elapsedMS
    renderFrames++
    if (renderMs>=1000) {
      measuredFps=Math.round(renderFrames*1000/renderMs)
      renderMs=0
      renderFrames=0
    }
    for (const actor of portraits.values()) {
      const {sprite,x,y}=actor
      const dx=x-sprite.x,dy=y-sprite.y
      if (Math.abs(dx)+Math.abs(dy)>.7) {
        actor.direction=Math.abs(dx)>Math.abs(dy)?(dx>0?1:3):(dy>0?0:2)
        actor.gait+=Math.hypot(dx,dy)*ratio
        sprite.texture=actor.frames[actor.direction][Math.floor(actor.gait/5)%4]
        sprite.x+=dx*ratio
        sprite.y+=dy*ratio
      } else {
        sprite.texture=actor.frames[actor.direction][0]
        sprite.position.set(x,y)
      }
    }
  })
  center(CAMP)
  return {
    fps:()=>measuredFps,
    sample() {
      if (sampleMs<1000) return undefined
      const sorted=[...frameTimes].sort((a,b)=>a-b)
      return { seconds:Math.floor(sampleMs/1000), frames:frameTimes.length,
        average:Math.round(frameTimes.length*1000/sampleMs), p95:Math.round(sorted[Math.ceil(sorted.length*.95)-1]*10)/10 }
    },
    environment(weather:Weather,time:number,active:boolean) {climate=weather;minute=time;running=active},
    center, select(p?: Point) { selected=p; outline(p) },
    setGrid(value: boolean) { grid=value; decorate() },
    setZone(value: typeof zone) { zone=value },
    map(data: World['tiles'],seed: number) {
      tiles = data
      if (terrain.texture !== Texture.EMPTY) terrain.texture.destroy(true)
      const pixels = paintWorld(data,seed)
      terrain.texture = Texture.from(pixels.image)
      terrain.texture.source.scaleMode = 'nearest'
      decorate()
      return pixels.mini
    },
    residents(data: World['residents'], reset: boolean) {
      if (reset) {
        for (const actor of portraits.values()) retire(actor)
        portraits.clear()
      }
      for (const resident of data) {
        const x = resident.x*TILE, y = resident.y*TILE
        let actor=portraits.get(resident.id)
        if (!actor) {
          const source=Texture.from(residentSheet(resident.color,resident.id)).source
          source.scaleMode='nearest'
          const frames=Array.from({length:4},(_,row)=>Array.from({length:4},(_,col)=>new Texture({
            source,frame:new Rectangle(col*TILE,row*TILE,TILE,TILE),
          })))
          const sprite=new Sprite(frames[0][0])
          people.addChild(sprite)
          sprite.position.set(x,y)
          actor={sprite,frames,x,y,direction:0,gait:0}
          portraits.set(resident.id,actor)
        }
        actor.sprite.alpha=resident.health>0?1:.35
        actor.x=x
        actor.y=y
      }
    },
    destroy() {
      document.removeEventListener('visibilitychange',clearBenchmark)
      for(const actor of portraits.values()) retire(actor)
      app.destroy(true,{children:true,texture:true,textureSource:true})
    },
  }
}
