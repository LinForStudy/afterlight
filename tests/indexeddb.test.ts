import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { capture, deleteSlot, listSlots, loadSlot, saveSlot } from '../src/game/saves'
import { generateWorld } from '../src/game/world'

it('commits and replaces a manual slot and deletes it without touching other saves', async () => {
  const automatic = capture('auto',generateWorld(2049),8,1)
  const manual = capture('slot1',generateWorld(6666),0,2)
  const other = capture('slot2',generateWorld(12345),2,3)
  await Promise.all([saveSlot(automatic),saveSlot(manual),saveSlot(other)])
  const replacement = capture('slot1',generateWorld(19),4,4)
  await saveSlot(replacement)
  expect(await loadSlot('slot1')).toEqual(replacement)
  expect((await listSlots()).map(info=>[info.slot,info.seed])).toEqual([
    ['auto',2049],['slot1',19],['slot2',12345],
  ])
  await deleteSlot('slot1')
  await expect(loadSlot('slot1')).rejects.toThrow('这个存档槽是空的')
  expect(await loadSlot('auto')).toEqual(automatic)
  expect(await loadSlot('slot2')).toEqual(other)
  expect((await listSlots()).map(info=>info.slot)).toEqual(['auto','slot2'])
})
