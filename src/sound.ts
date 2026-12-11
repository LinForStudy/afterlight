import type { StoryKind } from './game/events'

export function campSound() {
  let context:AudioContext | undefined
  let enabled=false
  function tone(frequencies:number[],volume:number) {
    if (!enabled || !context || context.state!=='running') return
    const start=context.currentTime
    frequencies.forEach((frequency,index)=>{
      const oscillator=context!.createOscillator()
      const gain=context!.createGain()
      const when=start+index*.085
      oscillator.type='sine'
      oscillator.frequency.setValueAtTime(frequency,when)
      gain.gain.setValueAtTime(.0001,when)
      gain.gain.exponentialRampToValueAtTime(volume,when+.018)
      gain.gain.exponentialRampToValueAtTime(.0001,when+.18)
      oscillator.connect(gain)
      gain.connect(context!.destination)
      oscillator.start(when)
      oscillator.stop(when+.2)
    })
  }
  return {
    async toggle() {
      if (enabled) { enabled=false; return false }
      try {
        context ??=new AudioContext()
        await context.resume()
        enabled=true
        tone([392,523],.055)
      } catch { enabled=false }
      return enabled
    },
    click() {tone([310],.025)},
    event(kind:StoryKind) {
      if (kind==='campaign') tone([261,329,392,523],.06)
      if (kind==='building'||kind==='repair') tone([329,440],.045)
      if (kind==='threat'||kind==='breakdown') tone([220,165],.05)
      if (kind==='arrival'||kind==='visitor') tone([392,494],.045)
    },
    close() {enabled=false; void context?.close().catch(()=>{})},
  }
}
