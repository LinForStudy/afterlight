import { expect, it } from 'vitest'
import { acceptVisitor, advanceEvents, DAY_TICKS, record, relationship, resolveSocial } from '../src/game/events'
import { continueSandbox, evaluateCampaign, sendSignal } from '../src/game/campaign'
import { generateWorld, idAt } from '../src/game/world'
import { step } from '../src/game/simulation'

it('records a deterministic event and enforces its cooldown', () => {
  const a=generateWorld(2049), b=generateWorld(2049)
  for (const w of [a,b]) {
    w.tick=DAY_TICKS
    advanceEvents(w)
    expect(w.visitor).toBeDefined()
    const count=w.stories.length
    w.tick+=120
    advanceEvents(w)
    expect(w.stories.length).toBe(count)
    expect(acceptVisitor(w)).toBe(true)
    expect(acceptVisitor(w)).toBe(false)
    expect(w.residents.at(-1)?.memories).toEqual([w.stories.at(-1)?.id])
  }
  expect(b).toEqual(a)
})

it('uses actual relationship changes and limits each personal memory list to 20', () => {
  const w=generateWorld(2049)
  const [a,b]=w.residents
  for(let step=0;step<23;step++) resolveSocial(w,a,b)
  expect(relationship(w,a,b)).toBe(relationship(w,b,a))
  expect(relationship(w,a,b)).toBeGreaterThan(0)
  expect(a.memories).toEqual(w.stories.slice(-20).map(s=>s.id))
  b.sickUntil=w.tick+180
  resolveSocial(w,a,b)
  expect(b.sickUntil).toBe(60)
  expect(w.stories.at(-1)?.kind).toBe('help')
})

it('admits and advances 50 distinct residents', () => {
  const w=generateWorld(123)
  for(let n=8;n<50;n++) {
    w.visitor={name:'旅人 '+n,color:'#aaa',seed:n,expiresAt:DAY_TICKS}
    expect(acceptVisitor(w)).toBe(true)
  }
  expect(w.residents).toHaveLength(50)
  for(let tick=0;tick<600;tick++) step(w)
  const ids=w.residents.filter(p=>p.health>0).map(p=>idAt(p.x,p.y))
  expect(new Set(ids).size).toBe(50)
  expect(w.tick).toBe(600)
  expect(w.stories.every((s,index)=>s.id===index+1)).toBe(true)
})

it('sends a signal only on day 100 with prerequisites, then continues in sandbox', () => {
  const w=generateWorld(2049)
  w.tick=99*DAY_TICKS-960
  expect(sendSignal(w)).toBe(false)
  for (const [id,kind] of [[1,'radio'],[2,'generator']] as const) {
    w.buildings[id]={tileId:id,kind,progress:0,ready:true,durability:100,nextCycle:0,planted:false}
  }
  w.powerUntil=w.tick+120
  w.threatUntil=w.tick+1
  expect(sendSignal(w)).toBe(false)
  w.tick++
  expect(sendSignal(w)).toBe(true)
  expect(w.campaign).toBe('won')
  expect(w.stories.at(-1)?.kind).toBe('campaign')
  expect(continueSandbox(w)).toBe(true)
  w.tick=100*DAY_TICKS
  evaluateCampaign(w)
  expect(w.campaign).toBe('sandbox')
  const lost=generateWorld(2049)
  lost.tick=w.tick
  evaluateCampaign(lost)
  expect(lost.campaign).toBe('lost')
})

it('interrupts outdoor work when a cautious resident is exposed to an active threat', () => {
  const w=generateWorld(2049)
  const p=w.residents[1]
  p.x=24
  p.y=36
  p.action='采集'
  p.job=idAt(p.x,p.y)
  w.jobs[p.job]={tileId:p.job,owner:p.id,progress:2,retryAt:0}
  w.tiles[p.job].zone='gather'
  w.threatUntil=120
  step(w)
  expect(p.action).toBe('撤回营地')
  expect(w.jobs[idAt(24,36)].owner).toBe(-1)
})

it('reports colony extinction as a terminal state', () => {
  const w=generateWorld(2049)
  for (const p of w.residents) p.health=0
  step(w)
  expect(w.campaign).toBe('lost')
  const ended=w.tick
  step(w)
  expect(w.tick).toBe(ended)
  expect(w.stories.at(-1)?.kind).toBe('campaign')
})
