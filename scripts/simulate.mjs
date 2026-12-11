import { createServer } from 'vite'
import { performance } from 'node:perf_hooks'

const seeds=process.argv.slice(2).map(Number)
const server=await createServer({server:{middlewareMode:true,watch:null,ws:false,hmr:false},appType:'custom'})
try {
  const {generateWorld, distance, CAMP, designate, idAt}=await server.ssrLoadModule('/src/game/world.ts')
  const {step}=await server.ssrLoadModule('/src/game/simulation.ts')
  const {DAY_TICKS, dayAt, acceptVisitor}=await server.ssrLoadModule('/src/game/events.ts')
  const {place}=await server.ssrLoadModule('/src/game/buildings.ts')
  const {sendSignal}=await server.ssrLoadModule('/src/game/campaign.ts')
  const {capture,decode}=await server.ssrLoadModule('/src/game/saves.ts')
  for (const seed of seeds.length?seeds:[2049,6666,12345]) {
    let world=generateWorld(seed)
    const resources=['wood','stone','food','water','scrap','fuel','medicine']
    const openingStock={...world.stock}
    const hostStart=performance.now()
    function manage() {
      if (world.visitor && world.residents.length<12 && world.stock.food>24 && world.stock.water>30)
        acceptVisitor(world)
      for (const resource of ['wood','stone','food','water','scrap']) {
        const limit={wood:70,stone:48,scrap:70,food:85,water:90}[resource]
        const marked=world.tiles.filter(t=>t.resource===resource && t.zone==='gather')
        if (world.stock[resource]>limit) {
          for (const tile of marked) designate(world,tile,tile,'none')
          continue
        }
        if (marked.some(t=>t.remaining!==0)) continue
        const candidates=world.tiles.filter(t=>t.resource===resource && t.remaining!==0)
          .sort((a,b)=>distance(a,CAMP)-distance(b,CAMP)||a.id-b.id)
        for(const tile of candidates.slice(0,resource==='scrap'?1:3)) designate(world,tile,tile,'gather')
      }
      const plan=['well','farm','storage','farm','shelter','workshop','generator','watchtower','radio','infirmary','campfire']
      for (const [index,kind] of plan.entries()) {
        if (Object.keys(world.buildings).length>index) continue
        const candidates=world.tiles.filter(tile=>tile.walkable && !tile.building && !tile.resource &&
            tile.zone==='none' && distance(tile,CAMP)>2 && distance(tile,CAMP)<15)
          .sort((a,b)=>distance(a,CAMP)-distance(b,CAMP)||a.id-b.id)
        const site=candidates.find(tile=>Object.values(world.buildings).every(b=>distance(tile,world.tiles[b.tileId])>1))
        if (site) place(world,site,kind)
        break
      }
    }
    let maxStep=0
    let maxJobs=0
    let lastSnapshotTick=0
    while (world.tick<DAY_TICKS*100 && world.campaign==='active') {
      if (world.tick%240===0) manage()
      const start=performance.now()
      step(world)
      maxStep=Math.max(maxStep,performance.now()-start)
      maxJobs=Math.max(maxJobs,Object.keys(world.jobs).length)
      for (const resource of resources) {
        const {received,spent}=world.ledger[resource]
        if (world.stock[resource]!==openingStock[resource]+received-spent || world.stock[resource]<0)
          throw new Error('Unbalanced stock ledger: '+resource)
      }
      if (world.tick%120===0) {
        const positions=world.residents.filter(p=>p.health>0).map(p=>idAt(p.x,p.y))
        if (positions.length!==new Set(positions).size) throw new Error('Overlapping residents')
        const claims=world.residents.filter(p=>p.job!==undefined).map(p=>p.job)
        if (claims.length!==new Set(claims).size) throw new Error('Duplicate claim')
      }
      if (world.tick===DAY_TICKS*29-960) {
        world=decode(JSON.parse(JSON.stringify(capture('slot1',world,8,1)))).world
        lastSnapshotTick=world.tick
      }
      if (dayAt(world.tick)===100) sendSignal(world)
    }
    const alive=world.residents.filter(p=>p.health>0)
    console.log(JSON.stringify({seed,day:dayAt(world.tick),tick:world.tick,campaign:world.campaign,
      alive:alive.length,deaths:world.residents.length-alive.length,stock:world.stock,
      morale:alive.length?+(alive.reduce((sum,p)=>sum+p.mood,0)/alive.length).toFixed(2):0,
      buildings:Object.values(world.buildings).filter(b=>b.ready).map(b=>b.kind),
      events:Object.groupBy(world.stories,s=>s.kind),ledger:world.ledger,
      reloadedAt:lastSnapshotTick,metrics:{maxStepMs:+maxStep.toFixed(2),maxJobs,elapsedMs:Math.round(performance.now()-hostStart)}},
      (key,value)=>key==='events'?Object.fromEntries(Object.entries(value).map(([name,events])=>[name,events.length])):value))
  }
} finally {
  await server.close()
}
