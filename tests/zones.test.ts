import { expect, it } from 'vitest'
import { designate, generateWorld, idAt } from '../src/game/world'
import { place } from '../src/game/buildings'

it('marks only the selected resource type within a mixed rectangle', () => {
  const world=generateWorld(2049)
  designate(world,{x:0,y:0},{x:63,y:63},'gather','scrap')
  const designated=world.tiles.filter(tile=>tile.zone==='gather')
  expect(designated.length).toBeGreaterThan(0)
  expect(designated.every(tile=>tile.resource==='scrap' && tile.walkable)).toBe(true)
})

it('allows a farm on reserved farmland and leaves other facilities outside it', () => {
  const world=generateWorld(2049)
  const point={x:26,y:30}
  expect(designate(world,point,point,'farm')).toBe(true)
  expect(world.tiles[idAt(point.x,point.y)].zone).toBe('farm')
  expect(place(world,point,'well')).toBeDefined()
  expect(place(world,point,'farm')).toBeUndefined()
})
