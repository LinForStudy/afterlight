import { distance, idAt, inside, neighbors, type Point, type Tile } from './world'

type Entry = { id:number; cost:number; heuristic:number }
function precedes(a:Entry,b:Entry) {
  const priority=a.cost+a.heuristic-b.cost-b.heuristic
  return priority<0 || priority===0 && (a.heuristic<b.heuristic || a.heuristic===b.heuristic && a.id<b.id)
}
function push(heap:Entry[],entry:Entry) {
  let index=heap.length
  heap.push(entry)
  while (index>0) {
    const parent=(index-1)>>1
    if (!precedes(entry,heap[parent])) break
    heap[index]=heap[parent]
    index=parent
  }
  heap[index]=entry
}
function pop(heap:Entry[]) {
  const first=heap[0]
  const last=heap.pop()!
  if (!heap.length) return first
  let index=0
  while (index*2+1<heap.length) {
    const left=index*2+1
    const right=left+1
    const child=right<heap.length && precedes(heap[right],heap[left])?right:left
    if (!precedes(heap[child],last)) break
    heap[index]=heap[child]
    index=child
  }
  heap[index]=last
  return first
}

export function findPath(tiles:Tile[],from:Point,to:Point,occupied=new Set<number>()):Point[] {
  if (!inside(from.x,from.y) || !inside(to.x,to.y)) return []
  const start=idAt(from.x,from.y), end=idAt(to.x,to.y)
  if (start===end || !tiles[end]?.walkable || tiles[end].zone==='forbid' || occupied.has(end)) return []
  const open:Entry[]=[{id:start,cost:0,heuristic:distance(from,to)}]
  const costs=new Map([[start,0]])
  const parents=new Map<number,number>()
  while (open.length) {
    const current=pop(open)
    if (costs.get(current.id)!==current.cost) continue
    if (current.id===end) {
      const path:Point[]=[]
      for (let id=end;id!==start;id=parents.get(id)!) {
        const {x,y}=tiles[id]
        path.push({x,y})
      }
      return path.reverse()
    }
    for (const point of neighbors(tiles[current.id])) {
      const id=idAt(point.x,point.y), tile=tiles[id]
      if (!tile.walkable || tile.zone==='forbid' || occupied.has(id)) continue
      const cost=current.cost+tile.movementCost
      if (cost>=(costs.get(id)??Infinity)) continue
      costs.set(id,cost)
      parents.set(id,current.id)
      push(open,{id,cost,heuristic:distance(point,to)})
    }
  }
  return []
}
