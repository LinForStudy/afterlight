import { expect, it } from 'vitest'
import { place, workFacility, type BuildingKind } from '../src/game/buildings'
import { eat } from '../src/game/inventory'
import { generateWorld, idAt } from '../src/game/world'

function ready(kind:BuildingKind) {
  const world=generateWorld(2049)
  const target={x:26,y:30}
  const id=idAt(target.x,target.y)
  expect(place(world,target,kind)).toBeUndefined()
  const building=world.buildings[id]
  building.ready=true
  const [worker,patient]=world.residents
  worker.x=26
  worker.y=31
  worker.facility=id
  building.owner=worker.id
  return {world,building,worker,patient}
}

it('cooks existing food using fuelwood and feeds a larger serving', () => {
  const {world,building,worker}=ready('campfire')
  for(let n=0;n<10;n++) workFacility(world,worker,building)
  expect(world.stock.wood).toBe(19)
  expect(world.stock.food).toBe(80)
  expect(world.preparedMeals).toBeGreaterThan(0)
  const prepared=world.preparedMeals
  expect(eat(world)).toBe(67)
  expect(world.preparedMeals).toBe(prepared-1)
  expect(world.stock.food).toBe(79)
})

it('lets a resident treat a sick patient and records both participants', () => {
  const {world,building,worker,patient}=ready('infirmary')
  patient.x=25
  patient.y=31
  patient.health=55
  patient.sickUntil=1500
  for(let n=0;n<10;n++) workFacility(world,worker,building)
  expect(world.stock.medicine).toBe(3)
  expect(patient.health).toBeGreaterThan(55)
  expect(patient.sickUntil).toBeLessThan(1500)
  expect(world.stories.at(-1)?.people).toEqual([worker.id,patient.id])
  expect(world.relationships['0/1']).toBe(8)
})
