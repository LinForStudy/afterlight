import { dayAt, record } from './events'
import { freeStock } from './buildings'
import type { World } from './world'

export type Campaign = 'active' | 'won' | 'lost' | 'sandbox'
const PHASES = [
  [7,'建立营地','建造避难所，找到食物和水。'],
  [20,'稳定生存','用农田、水井和仓库建立稳定补给，准备医疗站。'],
  [40,'扩张发展','接纳来访者并建设工作坊。'],
  [60,'准备维修','收集废铁，开工建设发电机。'],
  [99,'试运行','建成通讯塔并准备两天补给。'],
  [100,'发送信号','检查发电、通讯塔、人口、士气和补给。'],
] as const
export function campaignPhase(tick:number) {
  return PHASES.find(([last])=>dayAt(tick)<=last)
}
export function objective(world:Pick<World,'tick'|'residents'|'buildings'|'powerUntil'|'threatUntil'>) {
  const alive=world.residents.filter(p=>p.health>0)
  const morale=alive.length ? alive.reduce((sum,p)=>sum+p.mood,0)/alive.length : 0
  return {
    day:dayAt(world.tick)>=100,
    population:alive.length>=8,
    tower:Object.values(world.buildings).some(b=>b.kind==='radio' && b.ready && b.durability>0),
    power:world.powerUntil>world.tick && Object.values(world.buildings).some(b=>b.kind==='generator' && b.ready && b.durability>0),
    safety:world.threatUntil<=world.tick && !alive.some(p=>p.health<30 || p.sickUntil>world.tick),
    morale:morale>=48,
    foodTarget:alive.length*2,
    waterTarget:alive.length*3,
  }
}
export function sendSignal(world:World) {
  if (world.campaign!=='active') return false
  const { foodTarget,waterTarget,...checks }=objective(world)
  if (!Object.values(checks).every(Boolean) || freeStock(world,'food')<foodTarget ||
      freeStock(world,'water')<waterTarget || dayAt(world.tick)!==100) return false
  world.campaign='won'
  record(world,'campaign','通讯塔成功发出了北谷营地的求救信号')
  return true
}
export function evaluateCampaign(world:World) {
  if (world.campaign!=='active') return
  if (!world.residents.some(p=>p.health>0) || dayAt(world.tick)>100) {
    world.campaign='lost'
    record(world,'campaign',dayAt(world.tick)>100?'第 100 天结束，通讯塔未能成功发出求救信号':'北谷营地已无幸存者')
  }
}
export function continueSandbox(world:World) {
  if (world.campaign!=='won') return false
  world.campaign='sandbox'
  record(world,'campaign','幸存者决定继续经营北谷营地')
  return true
}
