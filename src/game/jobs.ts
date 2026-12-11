import { CAMP, distance, idAt, neighbors, type NodeResource, type Point, type Resident, type Resource, type Tile, type World } from './world'

import { changeStock } from './inventory'
import { BUILDINGS, facilityTargets } from './buildings'

export const STORAGE_LIMIT = 480
const yieldPerTrip: Record<NodeResource, number> = { wood: 4, stone: 3, scrap: 2, food: 5, water: 8 }
export type HarvestJob = { tileId: number; owner: number; progress: number; retryAt: number }
export type Cargo = { resource: Resource; amount: number }

export function nodeSupply(tile: Tile) {
  return tile.remaining ?? (tile.resource === 'water' ? Infinity : 18)
}

export function releaseJob(world: World, resident: Resident) {
  if (resident.job === undefined) return
  const job = world.jobs[resident.job]
  if (job?.owner === resident.id) {
    job.owner = -1
    job.retryAt = world.tick + 20
  }
  resident.job = undefined
}

export function workScore(world: World, resident: Resident, tile: Tile) {
  if (!tile.resource || tile.zone !== 'gather' || nodeSupply(tile) <= 0) return -Infinity
  const job = world.jobs[tile.id]
  if (job && (job.owner >= 0 || job.retryAt > world.tick)) return -Infinity
  const scarcity = Math.max(0, 1 - world.stock[tile.resource] / 100)
  const risk = world.weather==='rain'||world.weather==='cold' ? .08 : 0
  const exposure = resident.traits.includes('谨慎') ? 1.6 : resident.traits.includes('勇敢') ? .5 : 1
  const effort = resident.traits.includes('勤奋') ? 0.12 : resident.traits.includes('懒散') ? -0.1 : 0
  return 0.34 + (resident.skills[0] / 100) * 0.25 + scarcity * 0.2 + effort + (world.priorities[tile.resource]-2) * 0.15
    - Math.min(1, distance(resident, tile) / 40) * 0.28 - resident.fatigue / 100 * 0.25 - risk*exposure
}

export function claim(world: World, resident: Resident, tile: Tile) {
  world.jobs[tile.id] = { tileId: tile.id, owner: resident.id,
    progress: world.jobs[tile.id]?.progress ?? 0, retryAt: 0 }
  resident.job = tile.id
}

export function harvest(world: World, resident: Resident, tile: Tile) {
  const job = world.jobs[tile.id]
  if (!tile.resource || job?.owner !== resident.id || distance(resident, tile) !== 0) return
  job.progress += 0.6 + resident.skills[0] / 100
  if (job.progress < (tile.resource === 'water' ? 7 : 12)) return
  const amount = Math.min(yieldPerTrip[tile.resource], nodeSupply(tile))
  if (tile.resource !== 'water') {
    tile.remaining = nodeSupply(tile) - amount
    if (tile.remaining === 0) world.terrainRevision++
  }
  resident.cargo = { resource: tile.resource, amount }
  delete world.jobs[tile.id]
  resident.job = undefined
}

export function unload(world: World, resident: Resident) {
  const cargo = resident.cargo
  if (!cargo || !isAtDepot(world,resident)) return
  const available = storageLimit(world) - Object.values(world.stock).reduce((sum, amount) => sum + amount, 0)
  const delivered = Math.max(0, Math.min(cargo.amount, available))
  changeStock(world,cargo.resource,delivered)
  cargo.amount -= delivered
  if (!cargo.amount) resident.cargo = undefined
}

const depots: Point[] = [CAMP, ...neighbors(CAMP)]
export function storageLimit(world:World) {
  return STORAGE_LIMIT + Object.values(world.buildings)
    .filter(building=>building.ready && building.kind==='storage' && building.durability>0)
    .reduce(sum=>sum+BUILDINGS.storage.capacity,0)
}
function depotPoints(world:World) {
  return depots.concat(Object.values(world.buildings)
    .filter(building=>building.ready && building.kind==='storage' && building.durability>0)
    .flatMap(building=>facilityTargets(world,building)))
}
export function isAtDepot(world:World, point: Point) {
  return depotPoints(world).some(depot => distance(point, depot) === 0)
}
export function depotTargets(world: World, resident: Resident, occupied: Set<number>) {
  return depotPoints(world).filter(point => {
    const id = idAt(point.x,point.y)
    return world.tiles[id].zone !== 'forbid' && (distance(point, resident) === 0 || !occupied.has(id))
  }).sort((a,b) => distance(a,resident) - distance(b,resident))
}
