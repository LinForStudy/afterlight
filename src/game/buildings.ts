import { CAMP, distance, idAt, inside, neighbors, type Point, type Resident, type Resource, type World } from './world'
import { changeStock } from './inventory'
import { record, strengthenRelationship } from './events'

type Cost = Partial<Record<Resource, number>>
export const BUILDINGS = {
  shelter: { name:'避难所', cost:{ wood:10 }, work:24, capacity:4, solid:true, purpose:'附近居民休息更快' },
  storage: { name:'仓库', cost:{ wood:8, stone:4 }, work:22, capacity:300, solid:true, purpose:'扩充库存并提供交付点' },
  farm: { name:'农田', cost:{ wood:4, food:4 }, work:18, capacity:0, solid:false, purpose:'居民播种和收割，消耗食物作为种子' },
  well: { name:'水井', cost:{ wood:5, stone:8 }, work:24, capacity:0, solid:true, purpose:'居民打水并搬运回仓库' },
  campfire: { name:'篝火', cost:{ wood:4, stone:3 }, work:12, capacity:0, solid:false, purpose:'居民烹饪，消耗木材为附近居民取暖' },
  workshop: { name:'工作坊', cost:{ wood:12, scrap:6 }, work:32, capacity:0, solid:true, purpose:'居民使用木材制作燃料' },
  infirmary: { name:'医疗站', cost:{ wood:14, stone:8 }, work:32, capacity:2, solid:true, purpose:'居民配药并治疗附近病患' },
  watchtower: { name:'瞭望塔', cost:{ wood:12, stone:6 }, work:30, capacity:0, solid:true, purpose:'减轻外部威胁' },
  generator: { name:'发电机', cost:{ scrap:16, stone:8 }, work:32, capacity:0, solid:true, purpose:'消耗燃料供电' },
  radio: { name:'通讯塔', cost:{ scrap:24, wood:14 }, work:48, capacity:0, solid:true, purpose:'接入电力后可用于发送求救信号' },
} satisfies Record<string,{ name:string; cost:Cost; work:number; capacity:number; solid:boolean; purpose:string }>
export type BuildingKind = keyof typeof BUILDINGS
export type Building = { tileId:number; kind:BuildingKind; progress:number; owner?:number;
  ready:boolean; durability:number; nextCycle:number; planted:boolean }

export function reserved(world:World, resource:Resource) {
  return Object.values(world.buildings).reduce((sum, building) => {
    const cost: Cost = BUILDINGS[building.kind].cost
    return sum + (building.ready ? 0 : cost[resource] ?? 0)
  },0)
}

export function freeStock(world:World, resource:Resource) {
  return Math.max(0,world.stock[resource]-reserved(world,resource))
}

export function place(world:World, point:Point, kind:BuildingKind): string | undefined {
  if (!inside(point.x,point.y) || !Object.hasOwn(BUILDINGS,kind)) return '施工坐标无效'
  const tile = world.tiles[idAt(point.x,point.y)]
  if (!tile.walkable || tile.building || tile.resource || (tile.zone!=='none' && !(tile.zone==='farm' && kind==='farm')) || distance(tile,CAMP) <= 1)
    return '请选择营地外围的空地'
  const definition = BUILDINGS[kind]
  for (const [name,quantity] of Object.entries(definition.cost)) {
    if (freeStock(world,name as Resource) < quantity) return '可用材料不足'
  }
  world.buildings[tile.id] = {tileId:tile.id,kind,progress:0,ready:false,durability:100,nextCycle:0,planted:false}
  tile.building = definition.name
  world.terrainRevision++
}

export function removeBuilding(world:World, point:Point, mode:'cancel'|'demolish'): string | undefined {
  if (!inside(point.x,point.y)) return '施工坐标无效'
  const id = idAt(point.x,point.y)
  const building = world.buildings[id]
  if (!building || building.ready!==(mode==='demolish'))
    return mode==='cancel'?'请选择未完工的施工地块':'请选择已完工的建筑'
  const worker = world.residents.find(person => person.facility === id)
  if (worker) {
    releaseFacility(world,worker)
    worker.path = []
    worker.goal = undefined
    worker.action = '待命'
  }
  delete world.buildings[id]
  const tile=world.tiles[id]
  delete tile.building
  tile.walkable=true
  if (tile.terrain==='farm') tile.terrain='dirt'
  if (building.kind==='generator' && !Object.values(world.buildings).some(b=>b.kind==='generator' && b.ready && b.durability>0))
    world.powerUntil=world.tick
  world.terrainRevision++
  if (mode==='demolish') record(world,'building','营地拆除了'+BUILDINGS[building.kind].name)
}

export function cancelSite(world:World,point:Point) { return removeBuilding(world,point,'cancel') }

export function claimShelter(world:World,resident:Resident,used:Map<number,number>) {
  for (const building of Object.values(world.buildings)) {
    if (building.kind!=='shelter' || !building.ready || building.durability<=0 ||
        distance(resident,world.tiles[building.tileId])>2) continue
    const count=used.get(building.tileId)??0
    if (count>=BUILDINGS.shelter.capacity) continue
    used.set(building.tileId,count+1)
    return true
  }
  return false
}

export function releaseFacility(world:World, resident:Resident) {
  if (resident.facility === undefined) return
  const building = world.buildings[resident.facility]
  if (building?.owner === resident.id) delete building.owner
  delete resident.facility
}

export function facilityTargets(world:World, building:Building) {
  return neighbors(world.tiles[building.tileId]).filter(point => {
    const tile = world.tiles[idAt(point.x,point.y)]
    return tile.walkable && tile.zone !== 'forbid'
  })
}

function patientAt(world:World,building:Building) {
  const tile=world.tiles[building.tileId]
  return world.residents.filter(p=>p.health>0 && (p.health<82 || p.sickUntil>world.tick) && distance(p,tile)<=4)
    .sort((a,b)=>a.health-b.health || a.id-b.id)[0]
}
function canCook(world:World) {
  return world.preparedMeals<Math.min(16,freeStock(world,'food')-3) && freeStock(world,'wood')>0
}
function medicalTask(world:World,building:Building) {
  if (patientAt(world,building) && freeStock(world,'medicine')>0) return 'treat'
  if (world.stock.medicine<8 && freeStock(world,'food')>=3 && freeStock(world,'fuel')>=1) return 'medicine'
}

export function facilityScore(world:World, resident:Resident, building:Building) {
  if (building.owner !== undefined || world.tiles[building.tileId].zone === 'forbid') return -Infinity
  const workerCost = distance(resident,world.tiles[building.tileId]) * .012 + resident.fatigue * .003
  if (!building.ready) return .65 + resident.skills[1] * .003 - workerCost
  if (building.durability < 70 && freeStock(world,'scrap') > 0) return .72 - workerCost
  if (world.tick < building.nextCycle || building.durability <= 0) return -Infinity
  const { kind, planted } = building
  if (kind === 'well') return .76 - workerCost - Math.min(.7,world.stock.water / 320)
  if (kind === 'farm' && (planted || freeStock(world,'food') >= 1)) {
    return .79 - workerCost - Math.min(.68,world.stock.food / 280)
  }
  if (kind === 'campfire' && canCook(world)) return .46 + resident.skills[3]*.002 - workerCost
  if (kind === 'infirmary') {
    const task=medicalTask(world,building)
    return task==='treat'?.8+resident.skills[4]*.002-workerCost:task==='medicine'?.42-workerCost:-Infinity
  }
  if (kind === 'workshop' && freeStock(world,'wood') >= 2 && world.stock.fuel < 24) return .47 - workerCost
  return -Infinity
}

export function runFacilities(world:World) {
  if (world.tick % 120 !== 0) return
  for (const building of Object.values(world.buildings)) {
    if (!building.ready || building.durability<=0) continue
    const tile = world.tiles[building.tileId]
    if (building.kind==='generator' && freeStock(world,'fuel')>0) {
      changeStock(world,'fuel',-1)
      world.powerUntil=world.tick+120
    }
    if (building.kind==='campfire' && freeStock(world,'wood')>0) {
      changeStock(world,'wood',-1)
      for (const person of world.residents) {
        if (person.health>0 && distance(person,tile)<=4) person.temperature=Math.min(37,person.temperature+.5)
      }
    }
  }
}

export function workFacility(world:World, resident:Resident, building:Building) {
  if (building.owner !== resident.id || distance(resident,world.tiles[building.tileId]) !== 1) return
  const definition = BUILDINGS[building.kind]
  if (!building.ready) {
    building.progress += .7 + resident.skills[1] * .014
    if (building.progress < definition.work) return
    const tile = world.tiles[building.tileId]
    if (definition.solid && world.residents.some(p=>p.health>0 && distance(p,tile)===0)) return
    for (const [resource,quantity] of Object.entries(definition.cost)) changeStock(world,resource as Resource,-quantity)
    building.ready = true
    building.progress = 0
    tile.walkable = !definition.solid
    if (building.kind === 'farm') tile.terrain = 'farm'
    world.terrainRevision++
    record(world,'building',resident.name+'建成了'+definition.name,[resident])
    releaseFacility(world,resident)
    return
  }
  if (building.durability < 70 && freeStock(world,'scrap') > 0) {
    building.progress += .7 + resident.skills[1] * .014
    if (building.progress >= 12) {
      changeStock(world,'scrap',-1)
      building.durability = 100
      record(world,'repair',resident.name+'修好了'+definition.name,[resident])
      building.progress = 0
      releaseFacility(world,resident)
    }
    return
  }
  if (building.durability <= 0 || world.tick < building.nextCycle) {
    releaseFacility(world,resident)
    return
  }
  const skillIndex={farm:2,campfire:3,infirmary:4,well:0,workshop:5} as const
  const skill=resident.skills[skillIndex[building.kind as keyof typeof skillIndex]??5]
  building.progress += .7 + skill * .015
  if (building.progress < 7) return
  if (building.kind === 'well') resident.cargo = {resource:'water',amount:12}
  if (building.kind === 'farm') {
    if (building.planted) resident.cargo = {resource:'food',amount:10+Math.floor(skill/12)}
    else if (freeStock(world,'food') >= 1) changeStock(world,'food',-1)
    else { releaseFacility(world,resident); return }
    building.planted = !building.planted
  }
  if (building.kind === 'workshop' && freeStock(world,'wood') >= 2) {
    changeStock(world,'wood',-2)
    resident.cargo = {resource:'fuel',amount:3}
  }
  if (building.kind==='campfire' && canCook(world)) {
    changeStock(world,'wood',-1)
    world.preparedMeals+=Math.min(freeStock(world,'food')-world.preparedMeals,3+Math.floor(skill/25))
  }
  if (building.kind==='infirmary') {
    const task=medicalTask(world,building)
    const patient=task==='treat'?patientAt(world,building):undefined
    if (patient) {
      changeStock(world,'medicine',-1)
      patient.health=Math.min(100,patient.health+10+skill*.16)
      patient.sickUntil=Math.max(world.tick,patient.sickUntil-480-6*skill)
      strengthenRelationship(world,resident,patient,8)
      record(world,'treatment',resident.name+'在医疗站治疗了'+patient.name,[...new Set([resident,patient])])
    } else if (task==='medicine') {
      changeStock(world,'food',-3)
      changeStock(world,'fuel',-1)
      resident.cargo={resource:'medicine',amount:2+Math.floor(skill/50)}
    }
  }
  const growing = building.kind === 'farm' && building.planted
  const growTicks = world.weather==='rain' || world.weather==='cold' ? 780 : 540
  building.nextCycle = world.tick + (growing ? growTicks : 32)
  building.progress = 0
  releaseFacility(world,resident)
}
