// Capture stage: uses the game code unchanged.
// Fixed seed, fixed clock and GPU timestamps injected from outside.
const seedRandom = (seed) => {
  let a = seed >>> 0
  Math.random = () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
seedRandom(1)

const ablate = new URLSearchParams(location.search).get('ablate')

// --- timestamps por passe -------------------------------------------------
const timing = { on: false, frames: [], pending: [] }
const MAXQ = 64
let dev, qset, qbuf
const requestDevice = GPUAdapter.prototype.requestDevice
GPUAdapter.prototype.requestDevice = async function (desc = {}) {
  const f = new Set(desc.requiredFeatures ?? [])
  timing.supported = this.features.has('timestamp-query')
  if (timing.supported) f.add('timestamp-query')
  dev = await requestDevice.call(this, { ...desc, requiredFeatures: [...f] })
  timing.adapter = `${this.info?.vendor} ${this.info?.architecture}`
  dev.addEventListener('uncapturederror', (e) =>
    console.error('WebGPU: ' + e.error.message),
  )
  if (timing.supported) {
    qset = dev.createQuerySet({ type: 'timestamp', count: MAXQ })
    qbuf = dev.createBuffer({
      size: MAXQ * 8,
      usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
    })
  }
  return dev
}
const createEncoder = GPUDevice.prototype.createCommandEncoder
GPUDevice.prototype.createCommandEncoder = function (d) {
  const enc = createEncoder.call(this, d)
  if (!timing.on || !timing.supported) return enc
  let n = 0
  const wrap = (name) => {
    const begin = enc[name]
    enc[name] = (desc = {}) => {
      if (n + 2 <= MAXQ && !desc.timestampWrites) {
        desc = {
          ...desc,
          timestampWrites: {
            querySet: qset,
            beginningOfPassWriteIndex: n,
            endOfPassWriteIndex: n + 1,
          },
        }
        n += 2
      }
      const pass = begin.call(enc, desc)
      if (ablate === 'no-shadow' && desc.colorAttachments?.length === 0)
        pass.drawIndexed = () => {}
      return pass
    }
  }
  wrap('beginRenderPass')
  wrap('beginComputePass')
  const finish = enc.finish
  enc.finish = (desc) => {
    if (!n) return finish.call(enc, desc)
    const read = this.createBuffer({
      size: n * 8,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })
    enc.resolveQuerySet(qset, 0, n, qbuf, 0)
    enc.copyBufferToBuffer(qbuf, 0, read, 0, n * 8)
    timing.last = read
    return finish.call(enc, desc)
  }
  return enc
}
async function readTiming() {
  const read = timing.last
  timing.last = undefined
  if (!read) return
  await read.mapAsync(GPUMapMode.READ)
  const t = [...new BigUint64Array(read.getMappedRange())].map(Number)
  read.destroy()
  const ends = t.filter((_, i) => i % 2)
  const starts = t.filter((_, i) => i % 2 === 0)
  return {
    total: (Math.max(...ends) - Math.min(...starts)) / 1e6,
    passes: starts.map((s, i) => (ends[i] - s) / 1e6),
  }
}

// --- ablation: swaps shader snippets in memory only, to find the bottleneck ---
const cuts = {
  'no-shadow': [], // the shadow pass runs without drawing anything
  'no-volume': ['var trans=1.;var light=vec3f(0.);\n if(!front){', 'var trans=1.;var light=vec3f(0.);\n if(false){'],
  'no-pcss': [' if(cheap){', ' if(true){'],
  'no-ssr': ['if(ambient.a>.02 && cam.quality>.5){', 'if(false){'],
  'no-occlusion': ['if(!sky && z<45.){', 'if(false){'],
  'geometry-only': [
    'var albedo=pow(f.tint.rgb,vec3f(2.2));',
    'var albedo=pow(f.tint.rgb,vec3f(2.2));if(cam.time>-1.){return Lit(vec4f(albedo,1.),vec4f(0.),vec4f(.5,.5,1.,0.),vec2f(0.));}',
  ],
}
if (ablate) {
  const [from, to] = cuts[ablate]
  const make = GPUDevice.prototype.createShaderModule
  GPUDevice.prototype.createShaderModule = function (d) {
    if (from && d.code.includes(from)) window.ablated = true
    return make.call(this, from ? { ...d, code: d.code.replace(from, to) } : d)
  }
  window.ablated = !from
}

// --- jogo -----------------------------------------------------------------
const [{ Renderer }, { woodland }, { materials }, { Match }, models, { HeadCam }] =
  await Promise.all([
    import('/src/engine/renderer.ts'),
    import('/src/game/arena.ts'),
    import('/src/game/materials.ts'),
    import('/src/game/match.ts'),
    import('/src/game/models.ts'),
    // The original version has no helmet camera.
    import(/* @vite-ignore */ location.origin + '/src/game/headcam.ts').catch(() => ({})),
  ])
await import('/src/style.css')
await document.fonts.load('800 24px "Barlow Condensed"')
const canvas = document.querySelector('canvas')
const { world, boxes } = woodland()
const renderer = await Renderer.create(canvas, materials(boxes))

const none = () => ({ keys: new Set(), fire: false, aim: false })
const pose = (a, p, yaw, more = {}) =>
  Object.assign(a, { p: [...p], yaw, ...more })
const running = { gait: 1, speed: 4.2 }

// Fixed cameras. The game has no night: "shade" covers the dark case.
export const cameras = {
  '1-start': { hero: [[0, 0, 19.4], 0, { pitch: -0.02 }] },
  '2-near': { hero: [[5.2, 0, 15.15], 0.12, { pitch: -0.12 }] },
  '3-far': { hero: [[13.9, 0, 19.6], -0.3, { pitch: 0.03 }] },
  '4-backlight': { hero: [[-6.2, 0, 12.6], 0.634, { pitch: 0.16 }] },
  '5-shade': { hero: [[-1.6, 0, 1.0], 2.55, { pitch: -0.04 }] },
  '6-athletes': {
    hero: [[0, 0, 19.4], 0, { pitch: -0.09, ads: 1 }],
    setup(m) {
      pose(m.players[5], [-1.0, 0, 16.4], 2.7, { cycle: 0.22, ...running })
      pose(m.players[6], [0.25, 0, 16.7], 3.35, { eye: 1.08 })
      pose(m.players[1], [1.45, 0, 16.2], -0.7, { cycle: 0.6, ...running })
    },
  },
  '7-ground': { hero: [[-9.3, 0, 5.6], 0.9, { pitch: -0.5, eye: 1.04 }] },
  '9-prone': {
    hero: [[2.9, 0, 17.2], -0.25, { pitch: 0.02, down: true, prone: 1, eye: 0.4, bodyYaw: -0.25 }],
    setup(m) {
      pose(m.players[4], [9, 0, 19], 0)
      pose(m.players[5], [0.6, 0, 11.6], 2.9, { down: true, prone: 1, eye: 0.4, bodyYaw: 2.9 })
      pose(m.players[1], [1.2, 0, 14.2], 0.9, { down: true, prone: 1, eye: 0.4, bodyYaw: 0.9, cycle: 0.3, gait: 0.8, speed: 0.9 })
    },
  },
  '10-actions': {
    hero: [[2.2, 0, 19.2], -0.35, { pitch: -0.12 }],
    setup(m) {
      pose(m.players[4], [2.6, 0.22, 15.4], -1.5, { bodyYaw: -1.5, down: true, prone: 0.62, dive: 0.68, eye: 0.86, v: [-5.8, -0.2, 0] })
      pose(m.players[5], [0.2, 0, 14.6], 2.5, { down: true, prone: 1, eye: 0.4, bodyYaw: 2.5 })
      pose(m.players[3], [-0.7, 0.42, 16.6], 0.8, { v: [2, 1, -2], speed: 3, gait: 1, cycle: 0.1 })
      pose(m.players[6], [1.3, 0, 13.6], 3.3, { reload: 0.8 })
    },
  },
  '12-models': {
    hero: [[0.6, 0, 19.4], -0.1, { pitch: -0.05, ads: 0 }],
    setup(m) {
      pose(m.players[4], [9, 0, 19], 0)
      pose(m.players[5], [0.15, 0, 17.6], 2.75)
      pose(m.players[3], [-0.75, 0, 17.4], -0.5)
    },
  },
  '13-corner': { hero: [[11.6, 0, 17.2], 2.36, { pitch: -0.24 }] },
  '14-fence': { hero: [[11.9, 0, -1.4], 0.95, { pitch: -0.24 }] },
  '15-paint': {
    hero: [[2.6, 0, 16.4], -0.2, { pitch: -0.1 }],
    setup(m) {
      pose(m.players[4], [9, 0, 19], 0)
      pose(m.players[5], [0.4, 0, 13.0], 2.75, { cycle: 0.22, ...running })
      const at = (p, player, more) => m.onEvent({ p, player, ...more })
      m.clock -= 0.12
      at(m.hero.head, m.hero, { kind: 'fire' })
      at([0.4, 0, 13.0], m.players[5], { kind: 'land' })
      for (const x of [2.5, 2.7]) at([x, 1.5, 15.6], m.players[5], { kind: 'hit', normal: [0, 0, 1], material: 2 })
      m.clock += 0.12
    },
  },
  '11-dive': { hero: [[2.9, 0, 18.9], -0.25, { pitch: -0.02 }], moving: true, dive: 20 },
  '8-motion': {
    hero: [[2.9, 0, 18.6], -0.2, { pitch: -0.03 }],
    moving: true,
  },
}

let state
function setup(name, quality, scale) {
  const c = cameras[name]
  seedRandom(7)
  renderer.quality = quality
  renderer.scale = scale
  const m = new Match(boxes, { duration: 120, difficulty: 1, velocity: 84 })
  m.phase = 'live'
  m.clock = 12
  const visuals = new models.Visuals()
  m.onEvent = (e) => (visuals.react ? visuals.react(e, m) : e.kind === 'hit' && visuals.hit(e, m.clock))
  const [p, yaw, more] = c.hero
  pose(m.hero, p, yaw, { eye: 1.61, ...more })
  c.setup?.(m)
  state = { c, m, visuals, frame: 0, carry: 0, input: none(), yaw, head: HeadCam && new HeadCam() }
}
// One frame; when moving, the simulation advances 1/60 s per frame.
function tick() {
  const { c, m, visuals, input } = state
  if (c.moving) {
    const f = state.frame
    input.keys = new Set(['KeyW', f % 160 < 80 ? 'KeyA' : 'KeyD'])
    input.fire = f % 50 < 12
    if (c.dive) {
      input.keys = new Set(f < c.dive ? ['KeyW', 'ShiftLeft'] : f === c.dive ? ['KeyW', 'KeyX'] : f > 110 ? ['KeyW'] : [])
      input.fire = false
    }
    m.hero.yaw = state.yaw + (c.dive ? 0 : 0.5 * Math.sin(f * 0.035))
    state.carry += 1 / 60
    while (state.carry >= 0.01) {
      m.step(0.01, input)
      state.carry -= 0.01
    }
    // captures measure the picture, not survival
    m.hero.out = false
  }
  state.frame++
  const start = performance.now()
  const cam = state.head
    ? state.head.look(m.hero, m.clock, 1 / 60, { helmet: 1, motion: 0.7, fov: 68 })
    : models.camera(m.hero, m.clock, 68)
  const scenes = [world, ...visuals.frame(m, m.hero, cam, [0, 0, 0])]
  renderer.render(
    cam,
    m.clock,
    scenes,
    false,
    m.players
      .filter((p) => !p.out || m.clock - p.outAt < 2.15)
      .map((p) => p.p),
  )
  return performance.now() - start
}
const raf = () => new Promise(requestAnimationFrame)
const stats = (list) => {
  const s = [...list].sort((a, b) => a - b)
  const q = (x) => +s[Math.min(s.length - 1, Math.floor(x * s.length))].toFixed(2)
  return {
    media: +(s.reduce((a, b) => a + b, 0) / s.length).toFixed(2),
    p50: q(0.5),
    p95: q(0.95),
    p99: q(0.99),
    max: q(1),
  }
}
window.stage = {
  names: Object.keys(cameras),
  info: () => ({ gpu: timing.adapter, timestamps: timing.supported }),
  async shoot(name, quality, scale, marks) {
    setup(name, quality, scale)
    const out = []
    const last = marks.at(-1)
    for (let i = 0; i <= last; i++) {
      await raf()
      tick()
      if (marks.includes(i)) out.push(canvas.toDataURL('image/png'))
    }
    return { images: out, size: [canvas.width, canvas.height] }
  },
  // Chained frames keep the GPU busy so it does not lower its clock.
  async measure(name, quality, scale, count = 240) {
    setup(name, quality, scale)
    for (let i = 0; i < 40; i++) {
      tick()
      await dev.queue.onSubmittedWorkDone()
    }
    const cpu = [], gpu = [], wall = [], passes = []
    timing.on = true
    for (let i = 0; i < count; i++) {
      const start = performance.now()
      cpu.push(tick())
      await dev.queue.onSubmittedWorkDone()
      wall.push(performance.now() - start)
      const t = await readTiming()
      if (t) {
        gpu.push(t.total)
        passes.push(t.passes)
      }
      if (i % 20 === 0) await raf()
    }
    timing.on = false
    return {
      size: [canvas.width, canvas.height],
      instances: renderer.instances,
      cpu: stats(cpu),
      gpu: gpu.length ? stats(gpu) : null,
      quadro: stats(wall),
      passes: passes.length
        ? passes[0].map((_, i) => stats(passes.map((p) => p[i])).p50)
        : [],
    }
  },
}
if (ablate && !window.ablated) throw Error('ablation did not find the snippet: ' + ablate)
window.ready = true
