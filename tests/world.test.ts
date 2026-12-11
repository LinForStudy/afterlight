import { describe, expect, it } from 'vitest'
import { CAMP, SIZE, designate, generateWorld, idAt, neighbors } from '../src/game/world'
import { findPath } from '../src/game/path'
import { step } from '../src/game/simulation'

describe('北谷世界与居民', () => {
  it('以相同种子复现地图和八位独立居民', () => {
    const a = generateWorld(2049), b = generateWorld(2049)
    expect(a).toEqual(b)
    expect(a.tiles).toHaveLength(64*64)
    expect(a.residents).toHaveLength(8)
    expect(new Set(a.residents.map(p => p.name)).size).toBe(8)
    expect(generateWorld(2050).tiles).not.toEqual(a.tiles)
  })
  it('多个种子的全部资源地块可从营地到达', () => {
    for (const seed of [0, 1, 2049, 6666, 4294967295]) {
      const {tiles} = generateWorld(seed)
      const frontier = [CAMP]
      const visited = new Set([idAt(CAMP.x,CAMP.y)])
      for (const point of frontier) for (const next of neighbors(point)) {
        const id = idAt(next.x,next.y)
        if (!visited.has(id) && tiles[id].walkable) {
          visited.add(id)
          frontier.push(next)
        }
      }
      expect(tiles.filter(tile => tile.resource && !visited.has(tile.id))).toEqual([])
      expect(tiles.some(tile => tile.resource === 'water' && Math.abs(tile.x-CAMP.x)<15)).toBe(true)
    }
  })
  it('A* 绕开静态障碍、动态占用和禁区', () => {
    const world = generateWorld(2049)
    const start={x:31,y:31}, goal={x:31,y:29}, blocked=idAt(30,31)
    designate(world,{x:32,y:30},{x:32,y:30},'forbid')
    const path = findPath(world.tiles,start,goal,new Set([blocked]))
    expect(path.at(-1)).toEqual(goal)
    expect(path.length).toBeGreaterThan(2)
    for (const p of path) {
      const tile = world.tiles[p.y*SIZE+p.x]
      expect(tile.walkable && tile.zone !== 'forbid' && tile.id !== blocked).toBe(true)
    }
  })
  it('固定 Tick 可复现，居民移动且不会重叠', () => {
    const a = generateWorld(2049), b = generateWorld(2049)
    a.residents[0].fatigue = b.residents[0].fatigue = 80
    const initial = a.residents.map(p => [p.x,p.y])
    for (let n=0;n<240;n++) {
      step(a)
      step(b)
      expect(new Set(a.residents.map(p => idAt(p.x,p.y))).size).toBe(8)
      const destinations=a.residents.filter(p=>p.path.length>0 && p.goal).map(p=>idAt(p.goal!.x,p.goal!.y))
      expect(new Set(destinations).size).toBe(destinations.length)
    }
    expect(a).toEqual(b)
    expect(a.residents.map(p => [p.x,p.y])).not.toEqual(initial)
    expect(a.residents.some(p => p.action === '休息')).toBe(true)
  })
})
