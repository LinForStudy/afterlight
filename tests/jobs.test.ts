import { expect, it } from 'vitest'
import { generateWorld, idAt, designate } from '../src/game/world'
import { claim, harvest, nodeSupply, STORAGE_LIMIT, unload } from '../src/game/jobs'
import { step } from '../src/game/simulation'

it('runs the full gather-to-depot loop with one worker per resource node', () => {
  const w = generateWorld(2049)
  const tile = w.tiles[idAt(24,36)]
  designate(w,tile,tile,'gather')
  let sawCargo = false
  for (let n=0; n<650; n++) {
    const stock = w.stock.scrap
    step(w)
    expect(w.residents.filter(person => person.job === tile.id).length).toBeLessThanOrEqual(1)
    if (w.residents.some(person => person.cargo?.resource === 'scrap')) sawCargo = true
    if (w.stock.scrap > stock) expect(sawCargo).toBe(true)
  }
  expect(sawCargo).toBe(true)
  expect(w.stock.scrap).toBeGreaterThan(8)
  expect(w.stock.scrap - 8 + w.residents.reduce((sum,p)=>sum+(p.cargo?.resource==='scrap'?p.cargo.amount:0),0))
    .toBe(18-nodeSupply(tile))
})

it('keeps excess cargo when the depot fills', () => {
  const w = generateWorld(2049)
  const p = w.residents[0]
  p.x = 31
  p.y = 32
  w.stock = { wood: 0, stone: 0, scrap: 0, food: STORAGE_LIMIT-1, water: 0, fuel: 0, medicine: 0 }
  p.cargo = { resource: 'wood', amount: 4 }
  unload(w,p)
  expect(w.stock.wood).toBe(1)
  expect(p.cargo.amount).toBe(3)
})

it('interrupts work for an urgent need and releases its owner', () => {
  const w = generateWorld(2049)
  const p = w.residents[0]
  const tile = w.tiles[idAt(24,36)]
  designate(w,tile,tile,'gather')
  claim(w,p,tile)
  p.job = tile.id
  p.action = '采集'
  p.thirst = 92
  w.tick = 9
  step(w)
  expect(p.action).toBe('饮水')
  expect(w.jobs[tile.id].owner).toBe(-1)
  for (let n=0;n<100;n++) step(w)
  expect(p.thirst).toBeLessThan(50)
  expect(w.stock.water).toBe(95)
})

it('does not collect resources from beyond the node or from another owner', () => {
  const w = generateWorld(2049)
  const p = w.residents[0]
  const tile = w.tiles[idAt(24,36)]
  claim(w,p,tile)
  harvest(w,p,tile)
  expect(w.jobs[tile.id].progress).toBe(0)
  const other = w.residents[1]
  other.x=tile.x
  other.y=tile.y
  harvest(w,other,tile)
  expect(w.jobs[tile.id].progress).toBe(0)
})
