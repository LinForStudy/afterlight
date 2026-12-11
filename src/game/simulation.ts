import { CAMP, TICK_MINUTES, distance, idAt, random, type Point, type Resident, type World } from './world'
import { claim, depotTargets, harvest, isAtDepot, nodeSupply, releaseJob, unload, workScore } from './jobs'
import { changeStock, eat } from './inventory'
import { claimShelter, facilityScore, facilityTargets, freeStock, releaseFacility, runFacilities, workFacility } from './buildings'
import { advanceEvents, clamp, record, WEATHER } from './events'
import { evaluateCampaign } from './campaign'
import { findPath } from './path'

function route(world: World, resident: Resident, point: Point, occupied: Set<number>) {
  if (distance(point,resident) === 0) {
    resident.path = []
    resident.goal = point
    return true
  }
  if (world.residents.some(other=>other.id!==resident.id && other.health>0 &&
      other.path.length>0 && other.goal && distance(other.goal,point)===0)) return false
  const path = findPath(world.tiles,resident,point,occupied)
  if (!path.length) return false
  resident.path = path
  resident.goal = point
  resident.blocked = 0
  return true
}

function move(world: World, resident: Resident, occupied: Set<number>) {
  const next = resident.path[0]
  if (!next) return
  const tile = world.tiles[idAt(next.x,next.y)]
  if (!tile.walkable || tile.zone === 'forbid' || occupied.has(tile.id)) {
    if (++resident.blocked >= 3 || tile.zone === 'forbid') {
      resident.path = []
      if (resident.goal && route(world,resident,resident.goal,occupied)) return
      resident.goal = undefined
      releaseJob(world,resident)
      releaseFacility(world,resident)
    }
    return
  }
  occupied.delete(idAt(resident.x,resident.y))
  occupied.add(tile.id)
  resident.x = next.x
  resident.y = next.y
  resident.path.shift()
  resident.blocked = 0
}

function decide(world: World, resident: Resident, occupied: Set<number>, resourceTiles: World['tiles']) {
  const jobTile = resident.job === undefined ? undefined : world.tiles[resident.job]
  if (jobTile && (jobTile.zone !== 'gather' || nodeSupply(jobTile) <= 0)) {
    releaseJob(world,resident)
    resident.path = []
  }
  const foodScore = freeStock(world,'food') ? Math.max(0, resident.hunger - 25) / 55 : 0
  const waterScore = freeStock(world,'water') ? Math.max(0, resident.thirst - 25) / 50 : 0
  const restScore = resident.fatigue >= 72 ? 1.5 : 0
  const needs = [
    { action: '饮水', score: waterScore },
    { action: '进食', score: foodScore },
    { action: '休息', score: restScore },
  ] as const
  const urgent = [...needs].sort((a,b) => b.score-a.score)[0]
  let action = resident.action
  const exposed=world.threatUntil>world.tick && distance(resident,CAMP)>7 &&
    (resident.traits.includes('谨慎') || resident.health<45)
  if (exposed) {
    action='撤回营地'
  } else if (urgent.score >= 0.65) {
    action = urgent.action
  } else if ((action === '进食' && freeStock(world,'food') && resident.hunger > 45)
    || (action === '饮水' && freeStock(world,'water') && resident.thirst > 45)
    || (action === '休息' && resident.fatigue > 25)) {
    return
  } else if (resident.cargo) {
    action = '搬运'
  } else if (resident.job !== undefined) {
    action = '采集'
  } else if (resident.facility !== undefined) {
    action = world.buildings[resident.facility].ready ? '生产' : '施工'
  } else {
    const ranked = resourceTiles.map(tile => ({ tile, score: workScore(world,resident,tile) }))
      .filter(entry => entry.score >= 0.2)
      .sort((a,b) => b.score-a.score || a.tile.id-b.tile.id)
    const facilities = Object.values(world.buildings).map(building=>({building,score:facilityScore(world,resident,building)}))
      .filter(entry=>entry.score>=.2).sort((a,b)=>b.score-a.score || a.building.tileId-b.building.tileId)
    for (const {building,score} of facilities) {
      if (score < (ranked[0]?.score ?? 0)) break
      if (!facilityTargets(world,building).some(target=>route(world,resident,target,occupied))) continue
      building.owner = resident.id
      resident.facility = building.tileId
      resident.action = building.ready ? '生产' : '施工'
      return
    }
    for (const {tile} of ranked.slice(0,5)) {
      if (!route(world,resident,tile,occupied)) continue
      claim(world,resident,tile)
      resident.action = '采集'
      return
    }
    action = resident.path.length && action === '巡视' ? '巡视' : '待命'
  }
  if (action === resident.action) return
  if (action !== '采集') releaseJob(world,resident)
  if (action !== '施工' && action !== '生产') releaseFacility(world,resident)
  resident.path = []
  resident.goal = undefined
  resident.action = action
}

const harvestAreas = new WeakMap<World,{revision:number;tiles:World['tiles']}>()
function designatedResources(world:World) {
  const cached=harvestAreas.get(world)
  if (cached?.revision===world.terrainRevision) return cached.tiles
  const tiles=world.tiles.filter(tile=>tile.resource && tile.zone==='gather' && nodeSupply(tile)>0)
  harvestAreas.set(world,{revision:world.terrainRevision,tiles})
  return tiles
}

export function step(world: World) {
  if (world.campaign==='won' || world.campaign==='lost') return
  world.tick++
  advanceEvents(world)
  runFacilities(world)
  const weather = WEATHER[world.weather]
  const occupied = new Set(world.residents.filter(p => p.health > 0).map(p => idAt(p.x,p.y)))
  const shelterUse=new Map<number,number>()
  let resourceTiles: World['tiles'] | undefined
  for (const resident of world.residents) {
    if (!resident.health) continue
    resident.hunger = Math.min(100,resident.hunger + TICK_MINUTES * 0.037)
    resident.thirst = Math.min(100,resident.thirst + TICK_MINUTES * (world.weather==='heat' ? .078 : .052))
    resident.social=Math.min(100,resident.social+.034*(resident.traits.includes('社交') ? 1.4 : 1))
    resident.temperature+=(weather.temp-resident.temperature)*.005
    if (world.tick%120===0) {
      const strain=resident.hunger*.18+resident.thirst*.18+resident.fatigue*.19+resident.social*.07
      const target=83-strain-(resident.sickUntil>world.tick?12:0)+(resident.traits.includes('乐观')?7:0)
      resident.mood=clamp(resident.mood+(target-resident.mood)*.08,0,100)
    }
    const vital=resident.hunger>=99 || resident.thirst>=99
    const illness=resident.sickUntil>world.tick ? .018 : 0
    const chill=resident.temperature<35 ? .004 : 0
    const recovery=resident.hunger<70 && resident.thirst<70 && !illness && !chill ? .012 : 0
    resident.health=clamp(resident.health+TICK_MINUTES*(recovery-illness-chill-(vital?.25:0)),0,100)
    if (!resident.health) {
      releaseJob(world,resident)
      releaseFacility(world,resident)
      resident.action = '死亡'
      record(world,'death',resident.name+'没能熬过这一天',[resident])
      occupied.delete(idAt(resident.x,resident.y))
      continue
    }
    if (resident.socialUntil>world.tick) continue
    if ((world.tick % 10) === (resident.id % 10) || resident.fatigue >= 72) {
      resourceTiles ??= designatedResources(world)
      decide(world,resident,occupied,resourceTiles)
    }
    if (resident.action === '休息') {
      const sheltered=claimShelter(world,resident,shelterUse)
      resident.fatigue = Math.max(0,resident.fatigue - TICK_MINUTES * (sheltered ? .52 : .3))
      continue
    }
    resident.fatigue = Math.min(100,resident.fatigue + TICK_MINUTES * 0.065)
    if ((world.tick+resident.id) % weather.pace !== 0) continue
    if (resident.action === '进食' || resident.action === '饮水' || resident.action === '搬运' || resident.action==='撤回营地') {
      if (isAtDepot(world,resident)) {
        if (resident.action === '搬运') unload(world,resident)
        if (resident.action === '进食' && freeStock(world,'food') > 0) {
          resident.hunger = Math.max(0,resident.hunger-eat(world))
        }
        if (resident.action === '饮水' && freeStock(world,'water') > 0) {
          changeStock(world,'water',-1)
          resident.thirst = Math.max(0,resident.thirst-60)
        }
        resident.path = []
        resident.goal = undefined
        resident.action = '待命'
        continue
      }
      if (!resident.path.length) {
        for (const point of depotTargets(world,resident,occupied)) {
          if (route(world,resident,point,occupied)) break
        }
      }
    } else if (resident.facility !== undefined && !resident.path.length) {
      workFacility(world,resident,world.buildings[resident.facility])
    } else if (resident.job !== undefined && !resident.path.length) {
      const tile = world.tiles[resident.job]
      if (tile.zone === 'gather' && nodeSupply(tile) > 0 && distance(resident,tile) === 0) {
        harvest(world,resident,tile)
      } else {
        releaseJob(world,resident)
      }
    } else if (!resident.path.length && resident.action === '待命' && (world.tick+resident.id) % 12 === 0) {
      const rng = random(world.seed ^ (world.tick * 31337 + resident.id))
      const goal = { x: CAMP.x - 11 + Math.floor(rng()*23), y: CAMP.y - 9 + Math.floor(rng()*19) }
      if (route(world,resident,goal,occupied)) resident.action = '巡视'
    }
    move(world,resident,occupied)
  }
  evaluateCampaign(world)
}
