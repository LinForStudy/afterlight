import { emptyLedger } from './inventory'
import { SIZE, type World } from './world'
import type { Speed } from './protocol'

export const SLOTS = ['auto','slot1','slot2','slot3'] as const
export type Slot = typeof SLOTS[number]
export type Save = { schemaVersion:1; slot:Slot; savedAt:number; world:World; speed:Speed }
export type SaveInfo = { slot:Slot; savedAt:number; tick:number; seed:number; population:number }

export function capture(slot:Slot,world:World,speed:Speed,savedAt=Date.now()):Save {
  return { schemaVersion:1,slot,savedAt,world:structuredClone(world),speed }
}
export function decode(save:unknown):Save {
  if (!save || typeof save!=='object') throw new Error('存档格式无效')
  const candidate=save as Save
  if (candidate.schemaVersion!==1) throw new Error('存档版本不受支持')
  const { world,speed,slot }=candidate
  if (!SLOTS.includes(slot) || ![0,1,2,4,8].includes(speed) ||
      !world || !Number.isInteger(world.tick) || world.tick<0 || !Number.isInteger(world.seed) ||
      !Array.isArray(world.tiles) || world.tiles.length!==SIZE*SIZE ||
      !Array.isArray(world.residents) || !world.jobs || !world.buildings || !world.stock ||
      !Array.isArray(world.stories) || !world.relationships ||
      Object.values(world.stock).some(amount=>!Number.isFinite(amount) || amount<0)) throw new Error('存档状态无效')
  return { ...candidate, world:{...world,ledger:world.ledger??emptyLedger(),preparedMeals:world.preparedMeals??0} }
}

let connection: Promise<IDBDatabase> | undefined
function database() {
  if (connection) return connection
  connection = new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('afterlight',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('saves',{keyPath:'slot'})
    request.onsuccess=()=>{
      request.result.onversionchange=()=>{ request.result.close(); connection=undefined }
      resolve(request.result)
    }
    request.onerror=()=>reject(request.error)
    request.onblocked=()=>reject(new Error('存档库被其他标签页占用'))
  }).catch(error=>{ connection=undefined; throw error })
  return connection
}

async function transact<T>(mode:IDBTransactionMode, operation:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T> {
  const db=await database()
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction('saves',mode)
    const request=operation(transaction.objectStore('saves'))
    transaction.oncomplete=()=>resolve(request.result)
    transaction.onabort=()=>reject(transaction.error??new Error('存档操作已中止'))
    transaction.onerror=()=>reject(transaction.error??request.error)
  })
}

export async function saveSlot(save:Save) {
  await transact('readwrite',store=>store.put(save))
}
export async function loadSlot(slot:Slot) {
  const save=await transact<unknown>('readonly',store=>store.get(slot))
  if (!save) throw new Error('这个存档槽是空的')
  return decode(save)
}
export async function listSlots():Promise<SaveInfo[]> {
  const saves=await transact<Save[]>('readonly',store=>store.getAll())
  return saves.filter(save=>save.schemaVersion===1).map(({slot,savedAt,world})=>({
    slot,savedAt,seed:world.seed,tick:world.tick,population:world.residents.filter(p=>p.health>0).length,
  }))
}
export async function deleteSlot(slot:Slot) {
  await transact('readwrite',store=>store.delete(slot))
}
