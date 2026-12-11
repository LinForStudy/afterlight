import type { Resource, World } from './world'

export const RESOURCES = ['wood','stone','scrap','food','water','fuel','medicine'] as const satisfies readonly Resource[]
export type Ledger = Record<Resource,{ received:number; spent:number }>
export function emptyLedger():Ledger {
  return {
    wood:{received:0,spent:0},stone:{received:0,spent:0},scrap:{received:0,spent:0},
    food:{received:0,spent:0},water:{received:0,spent:0},fuel:{received:0,spent:0},medicine:{received:0,spent:0},
  }
}

export function eat(world:World) {
  const prepared=world.preparedMeals>0
  if (prepared) world.preparedMeals--
  changeStock(world,'food',-1)
  return prepared?67:55
}

/** All callers decide capacity or reservations before moving stock. */
export function changeStock(world:World,resource:Resource,delta:number) {
  const after=world.stock[resource]+delta
  if (!Number.isSafeInteger(after) || after<0) throw new RangeError('库存变更无效')
  world.stock[resource]=after
  if (resource==='food') world.preparedMeals=Math.min(world.preparedMeals,after)
  const line=world.ledger[resource]
  if (delta>0) line.received+=delta
  else line.spent-=delta
}
