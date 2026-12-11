import { expect, it } from 'vitest'
import { BUILDINGS, cancelSite, claimShelter, freeStock, place, removeBuilding, runFacilities } from '../src/game/buildings'
import { step } from '../src/game/simulation'
import { generateWorld, idAt } from '../src/game/world'

it('reserves each site atomically and releases materials on cancellation', () => {
  const w = generateWorld(2049)
  const a={x:27,y:30}, b={x:26,y:30}, c={x:25,y:30}
  expect(place(w,a,'shelter')).toBeUndefined()
  expect(place(w,b,'storage')).toBeUndefined()
  expect(freeStock(w,'wood')).toBe(2)
  expect(place(w,c,'well')).toBe('可用材料不足')
  expect(w.stock.wood).toBe(20)
  expect(cancelSite(w,a)).toBeUndefined()
  expect(freeStock(w,'wood')).toBe(12)
  expect(w.tiles[idAt(a.x,a.y)].building).toBeUndefined()
  expect(place(w,c,'well')).toBeUndefined()
})

it('has a resident build a well, consumes materials once, and delivers water', () => {
  const w = generateWorld(2049)
  const target={x:26,y:30}
  expect(place(w,target,'well')).toBeUndefined()
  const id=idAt(target.x,target.y)
  for(let tick=0;tick<520;tick++) {
    step(w)
    expect(w.residents.filter(p=>p.facility===id).length).toBeLessThanOrEqual(1)
  }
  expect(w.buildings[id].ready).toBe(true)
  expect(w.tiles[id].walkable).toBe(false)
  expect(w.stock.wood).toBe(20-BUILDINGS.well.cost.wood)
  expect(w.stock.stone).toBe(12-BUILDINGS.well.cost.stone)
  expect(w.ledger.wood.spent).toBe(BUILDINGS.well.cost.wood)
  expect(w.stock.water).toBe(96+w.ledger.water.received-w.ledger.water.spent)
  expect(w.stock.water).toBeGreaterThan(96)
})

it('protects food held for a farm until completion or cancellation', () => {
  const w=generateWorld(2049)
  const p=w.residents[0]
  w.stock.food=4
  expect(place(w,{x:26,y:30},'farm')).toBeUndefined()
  p.hunger=85
  p.x=31
  p.y=32
  for(let tick=0;tick<60;tick++) {
    step(w)
    expect(w.stock.food).toBe(freeStock(w,'food') + (w.buildings[idAt(26,30)].ready ? 0 : 4))
  }
  expect(p.hunger).toBeGreaterThan(85)
})

it('runs a fueled generator for a fixed interval', () => {
  const w=generateWorld(2049)
  w.stock.scrap=24
  const point={x:26,y:30}
  expect(place(w,point,'generator')).toBeUndefined()
  const generator=w.buildings[idAt(point.x,point.y)]
  generator.ready=true
  w.stock.fuel=1
  w.tick=120
  runFacilities(w)
  expect(w.stock.fuel).toBe(0)
  expect(w.powerUntil).toBe(240)
  w.tick=240
  runFacilities(w)
  expect(w.powerUntil).toBe(240)
})

it('reopens the tile when a completed building is demolished without refund', () => {
  const w=generateWorld(2049), p={x:26,y:30}, id=idAt(p.x,p.y)
  expect(place(w,p,'well')).toBeUndefined()
  for(let i=0;i<520;i++) step(w)
  expect(w.buildings[id].ready).toBe(true)
  expect(removeBuilding(w,p,'cancel')).toBeDefined()
  const stock={...w.stock}
  expect(removeBuilding(w,p,'demolish')).toBeUndefined()
  expect(w.stock).toEqual(stock)
  expect(w.tiles[id].walkable).toBe(true)
  expect(w.tiles[id].building).toBeUndefined()
  expect(w.residents.every(resident=>resident.facility!==id)).toBe(true)
})

it('limits sheltered recovery to four nearby residents per shelter', () => {
  const w=generateWorld(2049), p={x:26,y:30}, id=idAt(p.x,p.y)
  expect(place(w,p,'shelter')).toBeUndefined()
  w.buildings[id].ready=true
  const used=new Map<number,number>()
  const results=w.residents.map(resident=>claimShelter(w,{...resident,x:p.x,y:p.y+1},used))
  expect(results.filter(Boolean)).toHaveLength(4)
  expect(used.get(id)).toBe(4)
})
