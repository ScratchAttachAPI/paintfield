import type { V } from './math'
type Clip = [start: number, seconds: number]
export type Cue = {
  // Without a position the sound belongs to the listener's own body.
  at?: V
  gain?: number
  rate?: number
  delay?: number
  // Distance at which the sound keeps its full level.
  reach?: number
  // Lowpass in Hz, for sounds heard through cloth or a mask.
  low?: number
  // Share sent to the echo of the woods.
  echo?: number
}
const SOUND = 343
// Levels of the two ambience beds.
const BIRDS = 0.27,
  WIND = 0.2
const clampHz = (hz: number) => Math.min(20000, Math.max(120, hz))
export class AudioSpace {
  private ctx?: BaseAudioContext
  private master?: GainNode
  private woods?: GainNode
  private indoors?: GainNode
  private sheet?: AudioBuffer
  private table: Record<string, Clip[]> = {}
  private last: Record<string, number> = {}
  private noise?: AudioBuffer
  private beds: GainNode[] = []
  private eye: V = [0, 1.6, 0]
  private breathAt = 0
  private birdAt = 0
  private roofAt = 0
  // Tells whether something solid stands between two points.
  blocked: (from: V, to: V) => boolean = () => false
  // Places from which birds call.
  perches: V[] = []
  ready: Promise<void> = Promise.resolve()
  start() {
    if (this.ctx) {
      if (this.ctx instanceof AudioContext) void this.ctx.resume()
      return
    }
    const c = (this.ctx = new AudioContext())
    this.master = c.createGain()
    const limiter = c.createDynamicsCompressor()
    limiter.threshold.value = -9
    limiter.knee.value = 8
    limiter.ratio.value = 10
    limiter.attack.value = 0.002
    limiter.release.value = 0.14
    this.master.connect(limiter).connect(c.destination)
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    this.woods = this.space(this.forestEcho(c), 0.55)
    this.indoors = this.space(this.roofEcho(c), 0)
    this.birdAt = c.currentTime + 2
    this.ready = this.load(c)
  }
  private space(impulse: AudioBuffer, level: number) {
    const c = this.ctx!,
      input = c.createGain(),
      echo = c.createConvolver(),
      gain = c.createGain()
    echo.normalize = false
    echo.buffer = impulse
    gain.gain.value = level
    input.connect(echo).connect(gain).connect(this.master!)
    // The caller changes the wet level of the room, the sends stay fixed.
    return Object.assign(input, { wet: gain })
  }
  // Trunks return separate, dull reflections before the diffuse tail.
  private forestEcho(c: BaseAudioContext) {
    const rate = c.sampleRate,
      b = c.createBuffer(2, rate * 1.5, rate)
    for (let j = 0; j < 2; j++) {
      const a = b.getChannelData(j)
      let low = 0
      for (let i = Math.floor(rate * 0.03); i < a.length; i++) {
        const t = i / rate,
          k = 0.42 * Math.exp(-t * 2.6) + 0.03
        low += ((Math.random() * 2 - 1) * Math.exp(-t * 5.2) - low) * k
        a[i] = low * 0.062 * Math.min(1, (t - 0.03) / 0.05)
      }
      for (let n = 0; n < 26; n++) {
        const t = 0.018 + Math.random() ** 1.6 * 0.24,
          g = (0.11 * (Math.random() < 0.5 ? -1 : 1) * 0.02) / (t + 0.012),
          width = rate * (0.0002 + t * 0.0016),
          at = Math.floor(t * rate)
        for (let i = 0; i < width * 5; i++)
          a[at + i] += (g * Math.exp(-i / width)) / Math.sqrt(width * 0.2)
      }
    }
    return b
  }
  // Boards overhead: short, dense and boxy.
  private roofEcho(c: BaseAudioContext) {
    const rate = c.sampleRate,
      b = c.createBuffer(2, rate * 0.34, rate)
    for (let j = 0; j < 2; j++) {
      const a = b.getChannelData(j)
      let low = 0
      for (let i = Math.floor(rate * 0.004); i < a.length; i++) {
        low += (Math.random() * 2 - 1 - low) * 0.36
        a[i] = low * 0.15 * Math.exp((-i / rate) * 19)
      }
    }
    return b
  }
  private async load(c: BaseAudioContext) {
    const get = async (name: string) => {
      const r = await fetch('/assets/' + name)
      if (!r.ok) throw new Error(name + ': ' + r.status)
      return r
    }
    const decode = async (name: string) =>
      c.decodeAudioData(await (await get(name)).arrayBuffer())
    try {
      const [table, sheet, forest, gusts] = await Promise.all([
        get('sounds.json').then((r) => r.json()),
        decode('sounds.ogg'),
        decode('forest.ogg'),
        decode('gusts.ogg'),
      ])
      this.table = table
      this.sheet = sheet
      this.bed(forest, 0, 11, BIRDS)
      // The same gusts, far apart in time, make the wind move across the trees.
      this.bed(gusts, -0.75, 0, WIND)
      this.bed(gusts, 0.75, 31, WIND)
    } catch (e) {
      // The match stays playable in silence.
      console.warn('Sound is unavailable', e)
    }
  }
  private bed(
    buffer: AudioBuffer,
    side: number,
    offset: number,
    level: number,
  ) {
    const c = this.ctx!,
      src = c.createBufferSource(),
      gain = c.createGain(),
      pan = c.createStereoPanner()
    src.buffer = buffer
    src.loop = true
    pan.pan.value = side
    gain.gain.setValueAtTime(0, c.currentTime)
    gain.gain.linearRampToValueAtTime(level, c.currentTime + 1.5)
    src.connect(gain).connect(pan).connect(this.master!)
    src.start(c.currentTime, offset)
    this.beds.push(gain)
  }
  set volume(level: number) {
    if (this.master)
      this.master.gain.setTargetAtTime(level, this.ctx!.currentTime, 0.03)
  }
  // effort: 0 at rest, 1 out of breath. A muted breath belongs to a spectator.
  listen(eye: V, forward: V, effort: number, breathing = true) {
    if (!this.ctx) return
    const l = this.ctx.listener,
      t = this.ctx.currentTime
    const ease = (p: AudioParam, v: number) => p.setTargetAtTime(v, t, 0.015)
    ease(l.positionX, eye[0])
    ease(l.positionY, eye[1])
    ease(l.positionZ, eye[2])
    ease(l.forwardX, forward[0])
    ease(l.forwardY, forward[1])
    ease(l.forwardZ, forward[2])
    this.eye = [...eye]
    if (t >= this.roofAt) {
      this.roofAt = t + 0.2
      const roof = this.blocked(eye, [eye[0], eye[1] + 3, eye[2]]) ? 1 : 0
      const wet = (this.indoors as unknown as { wet: GainNode }).wet
      wet.gain.setTargetAtTime(roof * 0.8, t, 0.12)
      // Boards overhead take the edge off the wind and the birds.
      this.beds.forEach((b, i) =>
        b.gain.setTargetAtTime((i ? WIND : BIRDS) * (1 - 0.38 * roof), t, 0.3),
      )
    }
    if (!this.sheet) return
    if (breathing && t >= this.breathAt) {
      const tired = effort > 0.38
      this.play(tired ? 'tired' : 'calm', {
        gain: tired ? 0.16 + 0.42 * effort : 0.07 + 0.2 * effort,
        rate:
          (tired ? 0.86 + 0.24 * effort : 0.96) * (0.97 + Math.random() * 0.06),
        low: 2600,
        echo: 0,
      })
      this.breathAt =
        t + (tired ? 1.52 - 0.36 * effort : 3.5 + Math.random() * 0.7)
    }
    if (t >= this.birdAt && this.perches.length) {
      const pick = Math.random(),
        kind = pick < 0.6 ? 'robin' : pick < 0.82 ? 'blackbird' : 'crow'
      const at = this.perches[Math.floor(Math.random() * this.perches.length)]
      this.play(kind, {
        at,
        gain: kind === 'crow' ? 0.5 : 0.42,
        reach: 7,
        rate: 0.96 + Math.random() * 0.08,
        echo: 0.9,
      })
      this.birdAt = t + 3.5 + Math.random() * 9
    }
  }
  private pick(name: string) {
    const list = this.table[name]
    if (!list) return
    let i = Math.floor(Math.random() * list.length)
    if (i === this.last[name]) i = (i + 1) % list.length
    this.last[name] = i
    return list[i]
  }
  play(name: string, cue: Cue = {}) {
    if (!this.ctx || !this.sheet) return
    const clip = this.pick(name)
    if (!clip) return
    const src = this.ctx.createBufferSource(),
      rate = cue.rate ?? 1
    src.buffer = this.sheet
    src.playbackRate.value = rate
    const t = this.route(src, cue)
    src.start(t, clip[0], clip[1])
  }
  // A synthetic layer under the recordings: a sine drop, or a band of noise.
  thump(
    hz: number,
    end: number,
    seconds: number,
    cue: Cue = {},
    noise = false,
  ) {
    if (!this.ctx) return
    const c = this.ctx,
      env = c.createGain()
    let src: OscillatorNode | AudioBufferSourceNode
    if (noise) {
      src = c.createBufferSource()
      src.buffer = this.noise!
      src.loop = true
    } else src = c.createOscillator()
    const t = this.route(env, cue)
    if (src instanceof OscillatorNode) {
      src.frequency.setValueAtTime(hz, t)
      src.frequency.exponentialRampToValueAtTime(end, t + seconds)
      src.connect(env)
    } else {
      const f = c.createBiquadFilter()
      f.type = 'bandpass'
      f.Q.value = 0.9
      f.frequency.setValueAtTime(hz, t)
      f.frequency.exponentialRampToValueAtTime(end, t + seconds)
      src.connect(f).connect(env)
    }
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(1, t + Math.min(0.004, seconds * 0.2))
    env.gain.exponentialRampToValueAtTime(0.0001, t + seconds)
    src.start(t)
    src.stop(t + seconds + 0.01)
  }
  // Air dulls and delays a far sound; a wall between dulls and lowers it.
  private route(from: AudioNode, cue: Cue) {
    const c = this.ctx!,
      gain = c.createGain(),
      { at, low = 20000, echo = 0.5 } = cue
    let hz = low,
      level = cue.gain ?? 1,
      t = c.currentTime + (cue.delay ?? 0),
      distance = 0
    if (at) {
      distance = Math.hypot(...at.map((x, i) => x - this.eye[i]))
      t += distance / SOUND
      hz = Math.min(hz, 19000 * Math.exp(-distance / 30))
      if (distance > 1.5 && this.blocked(this.eye, at)) {
        hz = Math.min(hz, 1500 + 1800 * Math.exp(-distance / 12))
        level *= 0.62
      }
    }
    gain.gain.value = level
    let dry: AudioNode = from
    if (hz < 19000) {
      const f = c.createBiquadFilter()
      f.type = 'lowpass'
      f.Q.value = 0.4
      f.frequency.value = clampHz(hz)
      dry = dry.connect(f)
    }
    dry.connect(gain)
    const reach = cue.reach ?? 2.5
    let out: AudioNode = gain
    if (at) {
      const pan = c.createPanner()
      pan.panningModel = 'HRTF'
      pan.refDistance = reach
      pan.rolloffFactor = 1.05
      pan.positionX.value = at[0]
      pan.positionY.value = at[1]
      pan.positionZ.value = at[2]
      out = gain.connect(pan)
    }
    out.connect(this.master!)
    if (echo) {
      // The echo falls off more slowly than the direct sound.
      const send = c.createGain()
      send.gain.value =
        echo * (at ? Math.sqrt(reach / Math.max(reach, distance)) : 1)
      gain.connect(send)
      send.connect(this.woods!)
      send.connect(this.indoors!)
    }
    return t
  }
}
