import { emptyLedger, type Ledger } from './inventory'
import type { Campaign } from './campaign'
import type { Story, Visitor, Weather } from './events'
import type { Building } from './buildings'
import type { Cargo, HarvestJob } from './jobs'

export const SIZE = 64
export const TILE = 32
export const CAMP = { x: 31, y: 32 }
export const TICK_MINUTES = 0.5
export type Point = { x: number; y: number }
export type Terrain = 'grass' | 'forest' | 'stone' | 'water' | 'dirt' | 'ruin' | 'road' | 'farm'
export type NodeResource = 'wood' | 'stone' | 'scrap' | 'food' | 'water'
export type Resource = NodeResource | 'fuel' | 'medicine'
export type Zone = 'none' | 'gather' | 'forbid' | 'farm'
export type Tile = Point & {
  id: number; terrain: Terrain; walkable: boolean; movementCost: number
  resource?: NodeResource; remaining?: number; building?: string; zone: Zone
}
export type Resident = Point & {
  id: number; name: string; color: string; appearance: string; health: number
  hunger: number; thirst: number; fatigue: number; mood: number; social: number
  temperature: number; skills: number[]; traits: string[]
  path: Point[]; goal?: Point; action: '巡视' | '休息' | '待命' | '采集' | '搬运' | '进食' | '饮水' | '死亡' | '施工' | '生产' | '撤回营地'; blocked: number
  job?: number; cargo?: Cargo; facility?: number
  memories: number[]; sickUntil: number; socialUntil: number
}
export type World = {
  campaign: Campaign; stories: Story[]; relationships: Record<string, number>; weather: Weather
  visitor?: Visitor; nextEvent: number; threatUntil: number
  seed: number; tick: number; tiles: Tile[]; residents: Resident[]; terrainRevision: number; powerUntil: number; preparedMeals: number
  stock: Record<Resource, number>; ledger: Ledger; jobs: Record<number, HarvestJob>; priorities: Record<NodeResource, number>; buildings: Record<number, Building>
}
export const idAt = (x: number, y: number) => y * SIZE + x
export const inside = (x: number, y: number) =>
  Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < SIZE && y < SIZE
export const distance = (a: Point, b: Point) => Math.abs(a.x-b.x) + Math.abs(a.y-b.y)
export function random(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), state | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}
export function neighbors({ x, y }: Point) {
  return [{ x: x+1, y }, { x, y: y+1 }, { x: x-1, y }, { x, y: y-1 }]
    .filter(p => inside(p.x, p.y))
}
const names = ['林岚', '顾野', '沈禾', '周寻', '陆垚', '许星', '江黎', '程烁']
const colors = ['#c6855e','#76938e','#d2b361','#a48fae','#879753','#ba7566','#8191a6','#a78d6e']
const appearances = ['灰色短发','束发','深色卷发','针织帽','花白短发','头巾','深色长发','护耳帽']
const traits = ['勤奋','谨慎','乐观','社交','勇敢','懒散','自私']
export function generateWorld(seed: number): World {
  const rng = random(seed)
  let trees = Array.from({ length: SIZE * SIZE }, () => rng() < 0.49)
  for (let pass = 0; pass < 3; pass++) {
    trees = trees.map((_, id) => {
      const x = id % SIZE, y = Math.floor(id / SIZE)
      let count = 0
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (inside(x+dx, y+dy) && trees[idAt(x+dx, y+dy)]) count++
      }
      return count >= 5
    })
  }
  const tiles = trees.map((tree, id): Tile => {
    const x = id % SIZE, y = Math.floor(id / SIZE)
    const river = 43 + Math.round(3 * Math.sin(y / 8 + (seed % 7) / 3))
    const bend = Math.abs(x-river)
    const camp = distance({ x, y }, CAMP)
    const roll = rng()
    let terrain: Terrain = tree ? 'forest' : roll < 0.08 ? 'stone' : 'grass'
    let resource: NodeResource | undefined = tree ? 'wood' : roll < 0.08 ? 'stone' : roll > 0.96 ? 'food' : undefined
    if (!tree && roll>.915 && roll<.925) { terrain='ruin'; resource='scrap' }
    let building: string | undefined
    if (camp < 9) {
      terrain = y === 34 || x === 31 ? 'road' : 'grass'
      resource = undefined
    }
    if (y === 34 || y === 15 || y === 50) {
      terrain = 'road'
      resource = undefined
    } else if (bend <= 1) {
      terrain = 'water'
      resource = undefined
    } else if (bend === 2) {
      terrain = 'dirt'
      resource = 'water'
    }
    if (x === CAMP.x && y === CAMP.y) building = '营地物资点'
    if (x === 31 && y === 30) {
      building = '气象观测站'
      terrain = 'ruin'
    }
    if (x === 24 && y === 36) {
      terrain = 'ruin'
      resource = 'scrap'
    }
    return { x, y, id, terrain, resource, building, zone: 'none', walkable: terrain !== 'water' && building !== '气象观测站',
      movementCost: terrain === 'forest' || terrain === 'stone' ? 2 : 1 }
  })
  const residents = names.map((name, id): Resident => ({
    id, name, color: colors[id], appearance: appearances[id], x: 28 + id % 4, y: 32 + Math.floor(id / 4),
    health: 94 + id % 7, hunger: 7 + rng()*18, thirst: 10 + rng()*19, fatigue: rng()*62,
    mood: 55 + rng()*30, social: 10 + rng()*30, temperature: 36.5 + rng()*0.5,
    skills: traits.map((_, skill) => Math.floor(rng()*55) + (id % 7 === skill ? 40 : 5)),
    traits: [traits[id % 7], traits[(id+2+Math.floor(id/7)) % 7]],
    path: [], action: '待命', blocked: 0, memories: [], sickUntil: 0, socialUntil: 0,
  }))
  return { seed, tiles, residents, tick: 0, weather: 'sun', campaign: 'active', stories: [], relationships: {}, nextEvent: 1440, threatUntil: 0, terrainRevision: 0, powerUntil: 0, preparedMeals: 0, buildings: {}, ledger: emptyLedger(), jobs: {}, priorities: { wood: 2, stone: 2, scrap: 2, food: 2, water: 2 }, stock: { wood: 20, stone: 12, scrap: 8, food: 80, water: 96, fuel: 0, medicine: 4 } }
}
export function designate(world: World, a: Point, b: Point, zone: Zone, resource?: NodeResource) {
  if (!inside(a.x,a.y) || !inside(b.x,b.y)) return false
  const occupied = new Set(world.residents.filter(resident=>resident.health>0).map(p => idAt(p.x,p.y)))
  for (let y = Math.min(a.y,b.y); y <= Math.max(a.y,b.y); y++) {
    for (let x = Math.min(a.x,b.x); x <= Math.max(a.x,b.x); x++) {
      const tile = world.tiles[idAt(x,y)]
      if (zone==='gather' && resource && tile.resource!==resource) continue
      if (zone==='farm' && (tile.resource || tile.building || distance(tile,CAMP)<=1)) continue
      if (tile.walkable && (zone !== 'forbid' || !occupied.has(tile.id) && distance(tile,CAMP)>1)) tile.zone = zone
    }
  }
  world.terrainRevision++
  return true
}
