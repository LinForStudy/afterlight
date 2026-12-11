import { expect, it } from 'vitest'
import { capture, decode } from '../src/game/saves'
import { generateWorld, designate, idAt } from '../src/game/world'
import { place } from '../src/game/buildings'
import { step } from '../src/game/simulation'

it('round trips a running world with active plans and preserves continuation', () => {
  const w=generateWorld(2049)
  const p={x:24,y:36}
  designate(w,p,p,'gather')
  place(w,{x:26,y:30},'well')
  for(let i=0;i<22;i++) step(w)
  expect(w.jobs[idAt(p.x,p.y)]?.owner).toBeGreaterThanOrEqual(0)
  expect(Object.values(w.buildings)[0].ready).toBe(false)
  const saved=capture('slot1',w,8,100)
  const restored=decode(JSON.parse(JSON.stringify(saved))).world
  expect(restored).toEqual(w)
  for(let i=0;i<600;i++) { step(w); step(restored) }
  expect(restored).toEqual(w)
  expect(saved.world.tick).toBe(22)
})

it('loads earlier schema 1 saves with a new inventory ledger', () => {
  const save=capture('auto',generateWorld(2049),1,100)
  const {ledger,...earlier}=save.world
  const restored=decode({...save,world:earlier}).world
  expect(restored.ledger).toEqual(ledger)
  expect(restored.stock).toEqual(save.world.stock)
})

it('rejects an unsupported schema, incomplete map or negative inventories', () => {
  const save=capture('auto',generateWorld(2049),1,100)
  expect(()=>decode({...save,schemaVersion:2})).toThrow('版本')
  expect(()=>decode({...save,world:{...save.world,tiles:[]}})).toThrow('无效')
  save.world.stock.water=-1
  expect(()=>decode(save)).toThrow('无效')
})
