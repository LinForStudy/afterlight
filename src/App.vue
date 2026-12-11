<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { CAMP, SIZE, TICK_MINUTES, idAt, type Point, type NodeResource, type Resource, type World, type Zone } from './game/world'
import type { Command, SaveStatus, Snapshot, Speed } from './game/protocol'
import { mountMap } from './map'
import { BUILDINGS, type BuildingKind } from './game/buildings'
import { dayAt, WEATHER, type Story } from './game/events'
import { SLOTS, type Slot, type SaveInfo } from './game/saves'
import { campaignPhase, objective } from './game/campaign'
import { campSound } from './sound'
import { paintResident } from './pixels'

const host = ref<HTMLElement>()
const minimap = ref<HTMLCanvasElement>()
const state = shallowRef<Snapshot>()
const tiles = shallowRef<World['tiles']>([])
const residentId = ref<number>(0)
const position = ref<Point>()
const tool = ref<Zone | 'inspect'>('inspect')
const grid = ref(false)
const error = ref('')
const feedback = ref('')
const buildingKind = ref<BuildingKind>('shelter')
const seed = ref('2049')
const demolition=ref<Point>()
const tutorial=ref<HTMLDialogElement>()
const sound=campSound()
const audioOn=ref(false)
const benchmark=new URLSearchParams(location.search).get('benchmark')==='50'
const fps=ref(0)
const frameSample=shallowRef<{ seconds:number; frames:number; average:number; p95:number }>()
let fpsTimer:number|undefined
const seedDialog = ref<HTMLDialogElement>()
const saveDialog=ref<HTMLDialogElement>()
const saveSlots=shallowRef<SaveInfo[]>([])
const saveFeedback=ref('')
const pendingSave=ref(0)
const confirmation=ref<{type:'saveSlot'|'loadSlot'|'deleteSlot';slot:Slot}>()
const saveNames:Record<Slot,string>={auto:'自动存档',slot1:'存档 1',slot2:'存档 2',slot3:'存档 3'}
const storyDialog = ref<HTMLDialogElement>()
const journal = shallowRef<Story[]>([])
const recentStories = computed(()=>journal.value.slice().reverse())
const phase=computed(()=>state.value && campaignPhase(state.value.tick))
const mission = computed(()=>state.value && objective(state.value))
let map: Awaited<ReturnType<typeof mountMap>> | undefined
let worker: Worker | undefined
let nextId = 0
let disposed = false

function send(command: Command extends infer C ? C extends Command ? Omit<C,'id'> : never : never) {
  const id=++nextId
  if (command.type!=='listSlots' && command.type!=='startBenchmark') sound.click()
  worker?.postMessage({ ...command,id })
  return id
}
const resident = computed(() => state.value?.residents.find(p => p.id === residentId.value))
const tile = computed(() => position.value ? tiles.value[idAt(position.value.x,position.value.y)] : undefined)
const building = computed(()=>tile.value && state.value?.buildings[tile.value.id])
const labels: Record<Resource,string> = {wood:'木材',stone:'石材',scrap:'废铁',food:'食物',water:'水',fuel:'燃料',medicine:'药品'}
const selectedCost = computed(()=>Object.entries(BUILDINGS[buildingKind.value].cost)
  .map(([key,value])=>labels[key as Resource]+' '+value).join(' · '))
const portraitColor=computed(()=>resident.value?.color)
const portraitId=computed(()=>resident.value?.id??0)
const portrait=computed(()=>portraitColor.value?paintResident(portraitColor.value,portraitId.value).toDataURL():'')
const minutes = computed(() => (Math.floor((state.value?.tick ?? 0)*TICK_MINUTES)+480))
const day = computed(() => Math.floor(minutes.value/1440)+1)
const time = computed(() => [Math.floor(minutes.value/60)%24,minutes.value%60].map(n=>String(n).padStart(2,'0')).join(':'))
const supplies: [NodeResource,string,string][] = [['food','食物','◈'],['water','水','♦'],['wood','木材','▥'],['stone','石材','⬟'],['scrap','废铁','✦']]
const tools: [typeof tool.value,string,string][] = [['inspect','勘察','⌖'],['gather','标记采集区','⚑'],['farm','规划农田','▦'],['forbid','划为禁区','⊘'],['none','清除区域','⌫']]
const needs = [['生命','health'],['饥饿','hunger'],['口渴','thirst'],['疲劳','fatigue'],['心情','mood'],['社交需求','social']] as const
const skills = ['采集','建造','农业','烹饪','医疗','制造','战斗']
const terrain = { grass:'草地',forest:'森林',stone:'石地',water:'河流',dirt:'河滩',ruin:'废墟',road:'旧道',farm:'农田' }
const gatherResource=ref<NodeResource|''>('')
const priority = ref<NodeResource>('food')
const speeds: Speed[] = [0,1,2,4,8]

function focus(id: number) {
  const person = state.value?.residents.find(p=>p.id===id)
  if (!person) return
  residentId.value=id
  position.value=undefined
  map?.center(person)
  map?.select(person)
}
function choose(value: typeof tool.value) {
  tool.value=value
  map?.setZone(value)
}
function newGame() {
  if (!/^\d+$/.test(seed.value) || Number(seed.value)>0xffffffff) return
  send({ type:'new',seed:Number(seed.value) })
  seedDialog.value?.close()
}
function showSaves() {
  saveFeedback.value=''
  confirmation.value=undefined
  saveDialog.value?.showModal()
  pendingSave.value=send({type:'listSlots'})
}
function actOnSlot(type:'saveSlot'|'loadSlot'|'deleteSlot',slot:Slot) {
  if (type==='saveSlot' && !saveSlots.value.some(info=>info.slot===slot)) {
    pendingSave.value=send({type,slot})
  } else confirmation.value={type,slot}
}
function confirmSlot() {
  if (!confirmation.value) return
  pendingSave.value=send(confirmation.value)
  confirmation.value=undefined
}
function exportStories() {
  const lines=journal.value.map(story=>'第 '+dayAt(story.tick)+' 天 · '+story.text)
  const url=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'}))
  const link=document.createElement('a')
  link.href=url
  link.download='北谷营地故事-'+state.value?.seed+'.txt'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function miniJump(event: MouseEvent) {
  const rect = minimap.value!.getBoundingClientRect()
  map?.center({ x:(event.clientX-rect.left)/rect.width*SIZE, y:(event.clientY-rect.top)/rect.height*SIZE })
}
onMounted(async () => {
  try {
    map = await mountMap(host.value!, ({start,end}) => {
      if (tool.value !== 'inspect') send({ type:'zone',start,end,zone:tool.value,resource:tool.value==='gather'?(gatherResource.value||undefined):undefined })
      const person = tool.value === 'inspect' ? state.value?.residents.find(p=>p.x===end.x && p.y===end.y) : undefined
      residentId.value = person?.id ?? -1
      position.value=end
    },benchmark)
    if (disposed) { map.destroy(); return }
    worker = new Worker(new URL('./game/simulation.worker.ts',import.meta.url),{type:'module'})
    worker.onerror = () => { error.value='模拟线程停止运行，请刷新页面重试。' }
    fpsTimer=window.setInterval(()=>{fps.value=map?.fps()??0;frameSample.value=map?.sample()},1000)
    worker.onmessage = ({ data }: MessageEvent<Snapshot|SaveStatus>) => {
      if ('type' in data) {
        if (data.slots) saveSlots.value=data.slots
        if (data.feedback) saveFeedback.value=data.feedback
        if (data.requestId===pendingSave.value) pendingSave.value=0
        return
      }
      if (data.version < (state.value?.version ?? 0)) return
      if (data.feedback) feedback.value=data.feedback
      const reset = state.value?.version !== data.version
      if (reset) {
        feedback.value=''
        map?.center(CAMP)
        map?.select()
        demolition.value=undefined
        residentId.value=0
        position.value=undefined
      }
      if (data.tiles) {
        tiles.value=data.tiles
        const image=map?.map(data.tiles,data.seed)
        if (image) minimap.value?.getContext('2d')?.drawImage(image,0,0)
      }
      map?.residents(data.residents,reset)
      map?.environment(data.weather,Math.floor(data.tick*TICK_MINUTES+480)%1440,!!data.speed)
      if (data.stories) {
        if (!reset) for(const event of data.stories.slice(journal.value.length)) sound.event(event.kind)
        journal.value=data.stories
      }
      state.value=data
    }
    if (benchmark) send({type:'startBenchmark'})
  } catch (cause) { error.value='地图无法初始化。请确认浏览器启用了 WebGL。'; console.error(cause) }
})
onUnmounted(() => { disposed=true; clearInterval(fpsTimer); sound.close(); worker?.terminate(); map?.destroy() })
</script>

<template>
  <main class="game">
    <header>
      <div class="title"><span class="ember">✺</span><div><strong>AFTERLIGHT</strong><small>余 烬 边 境</small></div></div>
      <div class="clock"><small>第 {{ String(day).padStart(2,'0') }} 天</small><b>{{ time }}</b><small>{{ state ? WEATHER[state.weather].label : '—' }}</small></div>
      <div class="stocks">
        <div v-for="[key,label,icon] in supplies" :key="key" class="stock"><i>{{ icon }}</i><span>{{ label }} <b>{{ state?.stock[key] ?? '—' }}</b></span></div>
        <div v-if="state?.preparedMeals" class="stock">熟食 <b>{{ state.preparedMeals }}</b></div>
        <div class="stock">燃料 <b>{{ state?.stock.fuel ?? '—' }}</b></div>
        <div class="stock">药品 <b>{{ state?.stock.medicine ?? '—' }}</b></div>
      </div>
      <small v-if="state && state.powerUntil>state.tick">供电中</small>
      <button v-if="!benchmark" class="new" @click="seedDialog?.showModal()">新建营地</button>
      <button @click="tutorial?.showModal()">玩法</button>
      <button :aria-pressed="audioOn" @click="async()=>{audioOn=await sound.toggle()}">音效 {{ audioOn?'开':'关' }}</button>
    </header>
    <section class="board">
      <aside class="left">
        <h2>地图工具</h2>
        <button v-for="[value,label,icon] in tools" :key="value" :class="{active:tool===value}" :aria-pressed="tool===value" @click="choose(value)"><i>{{ icon }}</i>{{ label }}</button>
        <div v-if="tool==='gather'" class="priority"><select v-model="gatherResource" aria-label="采集区资源"><option value="">全部资源</option><option v-for="[key,label] in supplies" :key="key" :value="key">{{ label }}</option></select></div>
        <p class="hint">{{ tool==='inspect'?'单击查看，拖动平移。':'左键框选，右键拖动地图。' }}<br>滚轮调整缩放。</p>
        <h2>建设</h2>
        <div class="priority"><select v-model="buildingKind" aria-label="建筑类型"><option v-for="(definition,key) in BUILDINGS" :key="key" :value="key">{{ definition.name }}</option></select></div>
        <p class="hint">{{ selectedCost }}<br>{{ BUILDINGS[buildingKind].purpose }}</p>
        <button :disabled="!tile || !!tile.building" @click="tile && send({type:'place',target:tile,kind:buildingKind})">在所选地块开工</button>
        <h2>采集优先级</h2>
        <div class="priority"><select v-model="priority" aria-label="资源类型"><option v-for="[key,label] in supplies" :key="key" :value="key">{{ label }}</option></select>
          <button v-for="n in 3" :key="n" :aria-pressed="state?.priorities[priority]===n" @click="send({type:'priority',resource:priority,priority:n})">{{ n }}</button></div>
        <h2>营地居民 <span>{{ state?.residents.length ?? 0 }}</span></h2>
        <button v-for="person in state?.residents" :key="person.id" class="person" :class="{active:residentId===person.id}" @click="focus(person.id)">
          <span class="swatch" :style="{background:person.color}"></span>{{ person.name }} <small>{{ person.action }}</small>
        </button>
      </aside>
      <section class="mapPanel" aria-label="殖民地地图">
        <div ref="host" class="map"></div>
        <div class="mapLabel"><b>北谷气象站</b><small>64 × 64 · 种子 {{ state?.seed ?? 2049 }}</small></div>
        <div class="mapControls"><button @click="map?.center(CAMP)">营地</button><button :aria-pressed="grid" @click="grid=!grid;map?.setGrid(grid)">网格</button></div>
        <div v-if="error || !state" class="overlay">{{ error || '正在勘察北谷地形…' }}</div>
        <div class="miniPanel"><canvas ref="minimap" width="64" height="64" aria-label="点击小地图定位" @click="miniJump"></canvas></div>
      </section>
      <aside class="right">
        <section v-if="state?.visitor" class="visitor"><p>{{ state.visitor.name }}请求加入营地</p><button @click="send({type:'acceptVisitor'})">接纳</button></section>
        <template v-if="resident">
          <h2>居民档案</h2>
          <div class="identity"><img :src="portrait" alt=""><div><strong>{{ resident.name }}</strong><small>{{ resident.appearance }} · {{ resident.action }}</small></div></div>
          <div class="traits"><span v-for="trait in resident.traits" :key="trait">{{ trait }}</span></div>
          <p v-if="resident.cargo">携带 {{ labels[resident.cargo.resource] }} × {{ resident.cargo.amount }}</p>
          <h3>生理状态 <span>{{ resident.temperature.toFixed(1) }} °C</span></h3>
          <div v-for="[label,key] in needs" :key="key" class="meter"><span>{{ label }}</span><progress :value="resident[key]" max="100"></progress><b>{{ Math.round(resident[key]) }}</b></div>
          <h3>技能</h3>
          <div class="skills"><div v-for="(label,index) in skills" :key="label"><span>{{ label }}</span><b>{{ resident.skills[index] }}</b></div></div>
          <h3>居民关系</h3>
          <div v-for="peer in state?.residents.filter(p=>p.id!==resident?.id)" :key="peer.id" class="relationship">{{ peer.name }} <b>{{ state?.relationships[[Math.min(peer.id,resident.id),Math.max(peer.id,resident.id)].join('/')] ?? 0 }}</b></div>
          <h3>近期记忆</h3>
          <p v-for="story in recentStories.filter(e=>resident?.memories.includes(e.id))" :key="story.id">第 {{ dayAt(story.tick) }} 天 · {{ story.text }}</p>
        </template>
        <template v-else-if="tile">
          <h2>地块档案</h2><h3>{{ tile.building || terrain[tile.terrain] }} <span>{{ tile.x }}, {{ tile.y }}</span></h3>
          <template v-if="building">
            <p>{{ building.ready ? '已完工' : '施工 ' + Math.min(100,Math.floor(building.progress / BUILDINGS[building.kind].work * 100)) + '%' }}</p>
            <p v-if="building.ready">耐久 {{ building.durability }} / 100</p>
            <p>{{ BUILDINGS[building.kind].purpose }}</p>
            <button v-if="!building.ready" @click="send({type:'cancelSite',target:tile})">取消施工</button>
            <template v-else-if="demolition?.x===tile.x && demolition?.y===tile.y">
              <p>拆除后不返还材料。</p><button @click="demolition=undefined">保留</button> <button @click="send({type:'demolish',target:tile});demolition=undefined">确认拆除</button>
            </template>
            <button v-else @click="demolition={x:tile.x,y:tile.y}">拆除建筑</button>
          </template>
          <p>{{ tile.walkable ? '可通行' : '不可通行' }}</p>
          <p v-if="tile.building==='营地物资点'">共享库存 · 容量 480</p>
          <p v-if="tile.resource && tile.remaining === 0">资源已采尽</p>
          <p v-else-if="tile.resource">资源 {{ supplies.find(([key]) => key === tile?.resource)?.[1] }}</p>
          <p v-if="tile.zone !== 'none'">{{ tile.zone==='forbid'?'禁止进入':tile.zone==='farm'?'农田规划区':'采集规划区' }}</p>
        </template>
      </aside>
    </section>
    <footer><div class="status"><span class="light"></span>{{ state?.speed ? '模拟运行中' : '已暂停' }} <small v-if="state">Tick {{ state.tick }}<template v-if="benchmark"> · {{ fps }} FPS · {{ state.residents.length }} 人渲染测试</template><template v-if="frameSample"> · {{ frameSample.seconds }} s / {{ frameSample.frames }} 帧 · 平均 {{ frameSample.average }} FPS · P95 {{ frameSample.p95 }} ms</template></small></div>
      <div class="footerTools"><button @click="storyDialog?.showModal()">营地档案</button> <button :disabled="benchmark || !state || !!pendingSave" @click="showSaves">存档</button></div>
      <output class="feedback" role="status">{{ feedback }}</output>
      <div class="speeds" aria-label="模拟速度"><button v-for="speed in speeds" :key="speed" :aria-pressed="state?.speed===speed" :class="{active:state?.speed===speed}" @click="send({type:'speed',speed})">{{ speed ? speed+'×' : '暂停' }}</button></div>
    </footer>
    <dialog ref="tutorial" class="archive"><h2>北谷生存手册</h2>
      <ol><li>选择勘察，单击地块查看资源。拖动地图平移，滚轮缩放，单击居民列表定位。</li>
      <li>选择标记采集区，框选树林或河滩。居民会自行评估工作、休息和补给，运回物资才能入库。</li>
      <li>选择营地附近空地建造水井和农田。施工预留材料，居民完工后设施才投产。</li>
      <li>从营地档案查看故事和第 100 天发信条件，可在存档界面留档后再继续。</li></ol>
      <button @click="tutorial?.close()">返回营地</button>
    </dialog>
    <dialog ref="saveDialog" class="archive" @cancel="confirmation=undefined"><h2>本地存档</h2>
      <section v-for="slot in SLOTS" :key="slot" class="slot">
        <strong>{{ saveNames[slot] }}</strong>
        <small v-if="saveSlots.find(info=>info.slot===slot)">第 {{ dayAt(saveSlots.find(info=>info.slot===slot)!.tick) }} 天 · 种子 {{ saveSlots.find(info=>info.slot===slot)!.seed }}</small>
        <small v-else>空</small>
        <div><button v-if="slot!=='auto'" :disabled="!!pendingSave" @click="actOnSlot('saveSlot',slot)">保存</button>
        <button :disabled="!!pendingSave || !saveSlots.some(info=>info.slot===slot)" @click="actOnSlot('loadSlot',slot)">读取</button>
        <button :disabled="!!pendingSave || !saveSlots.some(info=>info.slot===slot)" @click="actOnSlot('deleteSlot',slot)">删除</button></div>
      </section>
      <p v-if="saveFeedback" role="status">{{ saveFeedback }}</p>
      <div v-if="confirmation" class="slot"><p>{{ confirmation.type==='loadSlot'?'读取后将替换当前进度。':confirmation.type==='deleteSlot'?'确认删除此存档？':'确认覆盖此存档？' }}</p><button @click="confirmation=undefined">取消</button> <button @click="confirmSlot">确认</button></div>
      <button @click="saveDialog?.close()">关闭存档</button>
    </dialog>
    <dialog ref="storyDialog" class="archive"><h2>殖民地故事档案</h2>
      <section v-if="mission"><h3>第 100 天发送求救信号</h3>
        <p v-if="phase && state?.campaign==='active'"><strong>{{ phase[1] }}</strong> · {{ phase[2] }}</p><p>至少 8 名幸存者、通讯塔完工、电力正常且士气达标，营地无重大危机。</p>
        <ul><li>人口 {{ mission.population?'达标':'不足' }} · 士气 {{ mission.morale?'达标':'不足' }}</li><li>通讯塔 {{ mission.tower?'就绪':'未就绪' }} · 电力 {{ mission.power?'在线':'离线' }}</li><li>食物 {{ state?.stock.food }}/{{ mission.foodTarget }} · 水 {{ state?.stock.water }}/{{ mission.waterTarget }} · {{ mission.safety?'无重大危机':'危机未解除' }}</li></ul>
        <button v-if="state?.campaign==='active'" :disabled="day!==100" @click="send({type:'sendSignal'})">发送信号</button>
        <button v-else-if="state?.campaign==='won'" @click="send({type:'continueSandbox'})">继续沙盒</button>
        <p v-else-if="state?.campaign==='lost'">战役失败</p>
      </section>
      <ol><li v-for="story in recentStories" :key="story.id"><small>第 {{ dayAt(story.tick) }} 天</small> {{ story.text }}</li></ol>
      <p v-if="!journal.length">暂时没有事件。</p>
      <p v-if="feedback" role="status">{{ feedback }}</p>
      <button v-if="journal.length" @click="exportStories">导出故事</button> <button @click="storyDialog?.close()">关闭档案</button>
    </dialog>
    <dialog ref="seedDialog"><form @submit.prevent="newGame">
      <h2>新建营地</h2><p>生成新的山谷和居民，当前进度将被替换。</p>
      <label>地图种子 <input v-model="seed" required pattern="[0-9]+" title="输入 0 至 4294967295 的整数" inputmode="numeric"></label>
      <p v-if="Number(seed)>0xffffffff" role="alert">种子最大为 4294967295。</p>
      <div class="dialogActions"><button type="button" @click="seedDialog?.close()">取消</button><button class="active" type="submit">开始</button></div>
    </form></dialog>
  </main>
</template>
