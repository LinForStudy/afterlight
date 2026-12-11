import type { Slot, SaveInfo } from './saves'
import type { BuildingKind } from './buildings'
import type { Point, NodeResource, World, Zone } from './world'
export type Speed = 0 | 1 | 2 | 4 | 8
export type Command = { id: number } & (
  | { type: 'acceptVisitor' | 'sendSignal' | 'continueSandbox' }
  | { type: 'listSlots' | 'startBenchmark' }
  | { type: 'saveSlot' | 'loadSlot' | 'deleteSlot'; slot: Slot }
  | { type: 'new'; seed: number }
  | { type: 'speed'; speed: Speed; feedback?: string }
  | { type: 'priority'; resource: NodeResource; priority: number }
  | { type: 'place'; target: Point; kind: BuildingKind }
  | { type: 'cancelSite' | 'demolish'; target: Point }
  | { type: 'zone'; start: Point; end: Point; zone: Zone; resource?: NodeResource }
)
export type SaveStatus = { type:'saveStatus'; slots?:SaveInfo[]; feedback?:string; requestId?:number }
export type Snapshot = Omit<World, 'tiles' | 'jobs' | 'stories' | 'ledger'> & { tiles?: World['tiles']; stories?: World['stories']; version: number; speed: Speed; feedback?: string }
