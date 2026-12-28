import type { V } from './math'
export class AudioSpace {
  private ctx?: AudioContext
  private master?: GainNode
  private noise?: AudioBuffer
  private reverb?: ConvolverNode
  private wind?: GainNode
  start() {
    if (this.ctx) {
      void this.ctx.resume()
      return
    }
    const c = (this.ctx = new AudioContext())
    this.master = c.createGain()
    const limiter = c.createDynamicsCompressor()
    this.master.connect(limiter).connect(c.destination)
    this.noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const tail = c.createBuffer(2, c.sampleRate * 0.8, c.sampleRate)
    for (let j = 0; j < 2; j++) {
      const a = tail.getChannelData(j)
      for (let i = 650; i < a.length; i++)
        a[i] = (Math.random() * 2 - 1) * Math.exp((-10 * i) / a.length)
    }
    this.reverb = c.createConvolver()
    this.reverb.buffer = tail
    const mix = c.createGain()
    mix.gain.value = 0.135
    this.reverb.connect(mix).connect(this.master)
    const src = c.createBufferSource()
    src.buffer = this.noise
    src.loop = true
    const filter = c.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 640
    this.wind = c.createGain()
    this.wind.gain.value = 0.04
    src.connect(filter).connect(this.wind).connect(this.master)
    src.start()
  }
  set volume(level: number) {
    if (this.master)
      this.master.gain.setTargetAtTime(level, this.ctx!.currentTime, 0.03)
  }
  listen(eye: V, forward: V, time: number, breath: number) {
    if (!this.ctx) return
    const l = this.ctx.listener
    l.positionX.value = eye[0]
    l.positionY.value = eye[1]
    l.positionZ.value = eye[2]
    l.forwardX.value = forward[0]
    l.forwardY.value = forward[1]
    l.forwardZ.value = forward[2]
    this.wind!.gain.value =
      0.04 +
      0.016 * Math.cos(time * 1.6) +
      (0.024 + 0.072 * breath) * Math.max(0, Math.sin(time * 3))
  }
  pulse(
    hz: number,
    end: number,
    seconds: number,
    volume: number,
    position?: V,
    noise = false,
    delay = 0,
  ) {
    if (!this.ctx) return
    const c = this.ctx,
      t = c.currentTime + delay,
      gain = c.createGain()
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.linearRampToValueAtTime(volume, t + 0.003)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds)
    const osc = noise ? c.createBufferSource() : c.createOscillator()
    if (osc instanceof AudioBufferSourceNode) {
      osc.buffer = this.noise!
      const filter = c.createBiquadFilter()
      filter.type = 'bandpass'
      filter.Q.value = 0.8
      filter.frequency.setValueAtTime(hz, t)
      filter.frequency.exponentialRampToValueAtTime(end, t + seconds)
      osc.connect(filter).connect(gain)
      osc.start(t, Math.random() * 2)
    } else {
      osc.frequency.setValueAtTime(hz, t)
      osc.frequency.exponentialRampToValueAtTime(end, t + seconds)
      osc.connect(gain)
      osc.start(t)
    }
    osc.stop(t + seconds + 0.01)
    let output: AudioNode = gain
    if (position) {
      const pan = c.createPanner()
      pan.panningModel = 'HRTF'
      pan.refDistance = 3
      pan.rolloffFactor = 0.92
      pan.positionX.value = position[0]
      pan.positionY.value = position[1]
      pan.positionZ.value = position[2]
      output = gain.connect(pan)
    }
    output.connect(this.master!)
    output.connect(this.reverb!)
  }
}
