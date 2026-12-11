import { designate, generateWorld } from './world'
import { continueSandbox, sendSignal } from './campaign'
import { acceptVisitor } from './events'
import { place, removeBuilding } from './buildings'
import { step } from './simulation'
import { capture, deleteSlot, listSlots, loadSlot, saveSlot, SLOTS } from './saves'
import type { Command, SaveStatus, Snapshot, Speed } from './protocol'

let world = generateWorld(2049)
let speed: Speed = 1
let version = 1
let previousCommand = 0
let lastStoryCount = -1
let saveQueue=Promise.resolve()
let loading=false
let benchmark=false
function replySave(payload:Omit<SaveStatus,'type'>) {
  self.postMessage({type:'saveStatus',...payload} satisfies SaveStatus)
}
function queueSave(operation:()=>Promise<void>,requestId?:number) {
  saveQueue=saveQueue.then(operation).catch(error=>{
    replySave({feedback:error instanceof Error?error.message:'存档操作失败',requestId})
  })
}
function installWorld(next:typeof world,nextSpeed:Speed) {
  world=next
  speed=next.campaign==='won' || next.campaign==='lost'?0:nextSpeed
  version++
  lastStoryCount=-1
  elapsed=0
  last=performance.now()
  send(true)
}
function send(full = false, feedback?: string) {
  const { tiles, jobs, stories, ledger, ...state } = world
  const snapshot: Snapshot = { ...state, version, speed, feedback, tiles: full ? tiles : undefined,
    stories: stories.length !== lastStoryCount ? stories : undefined }
  lastStoryCount=stories.length
  self.postMessage(snapshot)
}
let elapsed = 0
let last = performance.now()
setInterval(() => {
  const now = performance.now()
  if (loading) { last=now; return }
  elapsed += Math.min(250, now - last) * speed
  last = now
  const previousTerrain = world.terrainRevision
  while (elapsed >= 250 && speed) {
    const tick=world.tick
    step(world)
    if (!benchmark && world.tick!==tick && world.tick%720===0) {
      const save=capture('auto',world,speed)
      queueSave(async()=>{
        await saveSlot(save)
        replySave({slots:await listSlots()})
      })
    }
    elapsed -= 250
  }
  if (speed) {
    if (world.campaign==='won' || world.campaign==='lost') speed=0
    send(previousTerrain !== world.terrainRevision)
  }
}, 125)

self.onmessage = ({ data }: MessageEvent<Command>) => {
  if (data.id <= previousCommand) return
  previousCommand = data.id
  if (data.type==='startBenchmark') {
    benchmark=true
    const sandbox=generateWorld(2049)
    sandbox.campaign='sandbox'
    for(let n=8;n<50;n++) {
      sandbox.visitor={name:'居民 '+n,color:['#b18b64','#7d9a7a','#9b7f92'][n%3],seed:n,expiresAt:720}
      acceptVisitor(sandbox)
    }
    installWorld(sandbox,8)
  } else if (benchmark && (data.type==='listSlots' || data.type==='saveSlot' || data.type==='loadSlot' || data.type==='deleteSlot')) {
    replySave({feedback:'渲染测试模式不使用存档',requestId:data.id})
  } else if (data.type === 'listSlots') {
    queueSave(async()=>replySave({slots:await listSlots(),requestId:data.id}),data.id)
  } else if (data.type === 'saveSlot' || data.type === 'deleteSlot' || data.type === 'loadSlot') {
    if (!SLOTS.includes(data.slot) || data.slot==='auto' && data.type==='saveSlot') {
      replySave({feedback:'存档槽无效',requestId:data.id})
      return
    }
    const save=data.type==='saveSlot'?capture(data.slot,world,speed):undefined
    if (data.type==='loadSlot') loading=true
    queueSave(async()=>{
      try {
        if (save) await saveSlot(save)
        else if (data.type==='deleteSlot') await deleteSlot(data.slot)
        else if (data.type==='loadSlot') {
          const recovered=await loadSlot(data.slot)
          installWorld(recovered.world,recovered.speed)
        }
        replySave({slots:await listSlots(),requestId:data.id,
          feedback:data.type==='loadSlot'?'已读取存档':save?'已保存营地':'存档已删除'})
      } finally { if (data.type==='loadSlot') { loading=false; last=performance.now() } }
    },data.id)
  } else if (loading) {
    return
  } else if (data.type === 'new') {
    installWorld(generateWorld(data.seed),speed || 1)
  } else if (data.type === 'speed') {
    speed = world.campaign==='won' || world.campaign==='lost' ? 0 : data.speed
    last = performance.now()
    send()
  } else if (data.type === 'priority') {
    world.priorities[data.resource] = Math.min(3, Math.max(1, data.priority))
    send()
  } else if (data.type === 'acceptVisitor') {
    send(false,acceptVisitor(world) ? '新居民已加入' : '来访者已离开或营地无法接纳')
  } else if (data.type === 'sendSignal') {
    if (sendSignal(world)) { speed=0; send(false,'求救信号已发出') }
    else send(false,'当前条件不足，请查看战役目标')
  } else if (data.type === 'continueSandbox') {
    if (continueSandbox(world)) { speed=1; last=performance.now(); send() }
  } else if (data.type === 'place' || data.type === 'cancelSite' || data.type === 'demolish') {
    const error = data.type === 'place' ? place(world,data.target,data.kind) : removeBuilding(world,data.target,data.type==='demolish'?'demolish':'cancel')
    send(!error,error ?? (data.type === 'place' ? '施工任务已发布' : data.type==='demolish'?'建筑已拆除':'施工已取消，材料已解锁'))
  } else if (data.type === 'zone' && designate(world, data.start, data.end, data.zone,data.resource)) send(true)
}
send(true)
