import { CAMP, distance, random, type Resident, type World } from './world'
import { changeStock } from './inventory'
import { freeStock } from './buildings'
import { isAtDepot, storageLimit } from './jobs'

export const DAY_TICKS = 2880
export type Weather = 'sun' | 'cloud' | 'rain' | 'cold' | 'heat'
export const WEATHER: Record<Weather,{ label:string; temp:number; pace:number }> = {
  sun:{label:'晴',temp:36.8,pace:4}, cloud:{label:'阴',temp:36.6,pace:4},
  rain:{label:'暴雨',temp:35.8,pace:6}, cold:{label:'寒潮',temp:34.8,pace:5},
  heat:{label:'高温',temp:38.8,pace:4},
}
export type StoryKind = 'weather' | 'illness' | 'breakdown' | 'threat' | 'shortage' | 'visitor' |
  'arrival' | 'discovery' | 'social' | 'help' | 'conflict' | 'death' | 'building' | 'repair' | 'treatment' | 'spoilage' | 'campaign'
export type Story = { id:number; tick:number; kind:StoryKind; text:string; people:number[] }
export const dayAt = (tick:number) => Math.floor((tick+960)/DAY_TICKS)+1
export const clamp = (n:number,min:number,max:number) => Math.max(min,Math.min(max,n))
export function record(world:World,kind:StoryKind,text:string,participants:Resident[] = []) {
  const story = { id:world.stories.length+1,tick:world.tick,kind,text,people:participants.map(p=>p.id) }
  world.stories.push(story)
  for (const person of participants) {
    person.memories.push(story.id)
    if (person.memories.length>20) person.memories.shift()
  }
}

const relationKey = (a:Resident,b:Resident) => [Math.min(a.id,b.id),Math.max(a.id,b.id)].join('/')
export function relationship(world:World,a:Resident,b:Resident) {
  return world.relationships[relationKey(a,b)] ?? 0
}

export function strengthenRelationship(world:World,a:Resident,b:Resident,amount:number) {
  if (a.id!==b.id) world.relationships[relationKey(a,b)]=clamp(relationship(world,a,b)+amount,-100,100)
}

export function resolveSocial(world:World,a:Resident,b:Resident) {
  const current=relationship(world,a,b)
  const compatible=a.traits.some(trait=>b.traits.includes(trait))
  if (a.sickUntil>world.tick || b.sickUntil>world.tick) {
    const [helper,patient]=a.sickUntil>world.tick?[b,a]:[a,b]
    if (helper.sickUntil<=world.tick && current>=5 && !helper.traits.includes('自私')) {
      patient.sickUntil=Math.max(world.tick,patient.sickUntil-120)
      patient.mood=clamp(patient.mood+4,0,100)
      helper.socialUntil=patient.socialUntil=world.tick+16
      world.relationships[relationKey(a,b)]=clamp(current+8,-100,100)
      record(world,'help',helper.name+'照顾了生病的'+patient.name,[helper,patient])
      return
    }
  }
  const hungry=a.hunger>b.hunger?a:b
  const partner=hungry===a?b:a
  if (current>=12 && hungry.hunger>=60 && !partner.traits.includes('自私') &&
      isAtDepot(world,partner) && freeStock(world,'food')>=1) {
    changeStock(world,'food',-1)
    hungry.hunger=Math.max(0,hungry.hunger-30)
    a.socialUntil=b.socialUntil=world.tick+16
    world.relationships[relationKey(a,b)]=clamp(current+7,-100,100)
    record(world,'help',partner.name+'和'+hungry.name+'分享了一份食物',[partner,hungry])
    return
  }
  const comfort=current>=8 && Math.min(a.mood,b.mood)<42
  const tension = a.hunger+b.hunger>105 && (a.traits.includes('自私') || b.traits.includes('自私') || current<0)
  const delta=tension ? -9 : comfort ? 6 : compatible ? 5 : 3
  world.relationships[relationKey(a,b)]=clamp(current+delta,-100,100)
  for (const person of [a,b]) {
    person.mood=clamp(person.mood+(tension ? -5 : comfort ? 5 : 2),0,100)
    person.social=Math.max(0,person.social-28)
    person.socialUntil=world.tick+12
  }
  record(world,tension?'conflict':'social',a.name+'和'+b.name+(tension?'为伙食发生争执':comfort?'互相安慰了一会儿':'坐下来聊了一会儿'),[a,b])
}

export function acceptVisitor(world:World) {
  if (!world.visitor || world.visitor.expiresAt<=world.tick || world.residents.length>=50) return false
  const point=world.tiles.filter(tile=>tile.walkable && tile.zone!=='forbid' && distance(tile,CAMP)<=8
    && !world.residents.some(p=>p.health>0 && distance(p,tile)===0))
    .sort((a,b)=>distance(a,CAMP)-distance(b,CAMP) || a.id-b.id)[0]
  if (!point) return false
  const visitor=world.visitor
  const rng=random(visitor.seed)
  const person:Resident={
    x:point.x,y:point.y,id:world.residents.length,name:visitor.name,color:visitor.color,appearance:'旅行斗篷',
    health:86,hunger:38,thirst:43,fatigue:48,mood:63,social:45,temperature:36.5,
    skills:Array.from({length:7},()=>20+Math.floor(rng()*70)),
    traits:rng()<.5?['谨慎','勤奋']:['勇敢','社交'],
    path:[],action:'待命',blocked:0,memories:[],sickUntil:0,socialUntil:0,
  }
  world.residents.push(person)
  world.visitor=undefined
  record(world,'arrival',person.name+'留在了北谷营地',[person])
  return true
}
export type Visitor = { name:string; color:string; seed:number; expiresAt:number }
const visitorNames=['何川','白栎','姚安','苏葵','方舟','陶原','万宁','许苇']

export function advanceEvents(world:World) {
  if (world.visitor && world.visitor.expiresAt<=world.tick) world.visitor=undefined
  if (world.tick % 120 !== 0) return
  const alive=world.residents.filter(p=>p.health>0)
  if (!alive.length) return
  for (const person of alive) {
    if (person.social>=55 && person.action==='待命' && person.socialUntil<=world.tick) {
      const peer=alive.filter(p=>p.id!==person.id && p.social>=35 && p.action==='待命' &&
        p.socialUntil<=world.tick && distance(person,p)<=2)
        .sort((a,b)=>relationship(world,person,b)-relationship(world,person,a)||a.id-b.id)[0]
      if (peer) resolveSocial(world,person,peer)
    }
  }
  if (world.tick < world.nextEvent) return
  const rng=random(world.seed ^ Math.imul(world.tick,2246822519))
  const day=dayAt(world.tick)
  const season:Weather[]=day>=5?['sun','cloud','rain','cold','heat']:['sun','cloud','rain']
  const next=season[Math.floor(rng()*season.length)]
  if (next!==world.weather) {
    world.weather=next
    record(world,'weather','北谷天气转为'+WEATHER[next].label)
  }
  world.nextEvent=world.tick+DAY_TICKS/2+120*Math.floor(rng()*9)
  const roll=rng()
  const patient=alive[Math.floor(rng()*alive.length)]
  const buildings=Object.values(world.buildings).filter(b=>b.ready && b.durability>0)
  if (!world.visitor && world.residents.length<50 && (world.tick>=DAY_TICKS && !world.stories.some(s=>s.kind==='visitor') || roll<.22)) {
    const n=world.residents.length-8
    const name=visitorNames[n%visitorNames.length]+(n>=visitorNames.length?' '+(Math.floor(n/visitorNames.length)+1):'')
    world.visitor={name,color:['#b18b64','#7d9a7a','#9b7f92'][n%3],seed:Math.floor(rng()*2**32),expiresAt:world.tick+DAY_TICKS}
    record(world,'visitor',name+'请求加入营地')
  } else if (roll<.36 && day>=3 && patient.sickUntil<=world.tick) {
    patient.sickUntil=world.tick+DAY_TICKS
    record(world,'illness',patient.name+'病倒了',[patient])
  } else if (roll<.47 && buildings.length && day>=4) {
    const building=buildings[Math.floor(rng()*buildings.length)]
    building.durability=Math.max(0,building.durability-45)
    record(world,'breakdown',world.tiles[building.tileId].building+'发生故障')
  } else if (roll<.58 && day>=8) {
    const watch=buildings.some(b=>b.kind==='watchtower')
    const guard=alive.reduce((best,p)=>p.skills[6]>best.skills[6]?p:best)
    const loss=watch?0:Math.min(12,freeStock(world,'food'))
    changeStock(world,'food',-loss)
    world.threatUntil=world.tick+(watch?240:720)
    guard.mood=Math.max(0,guard.mood-(watch?2:8))
    record(world,'threat',watch?guard.name+'从瞭望塔提前发现外部威胁':'外部威胁打乱补给，损失食物 '+loss,[guard])
  } else if (freeStock(world,'food')<alive.length*2) {
    for (const person of alive) person.mood=Math.max(0,person.mood-6)
    record(world,'shortage','营地食物储备不足，居民开始担忧')
  } else if (next==='heat' && roll>=.58 && roll<.7 && freeStock(world,'food')>=25) {
    const loss=Math.min(8,Math.floor(freeStock(world,'food')*.08))
    changeStock(world,'food',-loss)
    record(world,'spoilage','高温导致库存食物腐坏 '+loss)
  } else if (roll>.83) {
    const room=storageLimit(world)-Object.values(world.stock).reduce((sum,n)=>sum+n,0)
    const amount=clamp(room,0,5)
    if (amount) {
      changeStock(world,'scrap',amount)
      record(world,'discovery','气象站旧物资箱中找到废铁 '+amount)
    }
  }
}
