// Records a real round, played by pilot.ts, as a 1080p60 video with the game's own sound.
// Every frame is rendered on a fixed clock, so footage is smooth on any machine:
// it shows the picture and the gameplay, not the live frame rate.
// Usage: node tools/visual/record.mjs <out.mp4> [--seed 10] [--from 1.4] [--to 30] [--keep folder]
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const args = process.argv.slice(2)
const opt = (k, d) => (args.includes('--' + k) ? args[args.indexOf('--' + k) + 1] : d)
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..')
const out = path.resolve(args[0]), work = path.resolve(opt('keep', path.join(tmpdir(), 'paintfield-video')))
const seed = +opt('seed', 10), from = +opt('from', 1.4), to = +opt('to', 30), rate = 60
mkdirSync(work, { recursive: true })
const server = await createServer({
  root, configFile: false, logLevel: 'error', cacheDir: path.join(tmpdir(), 'paintfield-record'),
  server: { port: 0, host: '127.0.0.1', hmr: false },
  plugins: [{
    name: 'expose-match',
    transform: (code, id) => id.endsWith('/src/main.ts')
      ? code + '\nObject.defineProperty(window, "game", { get: () => ({ match, sway, head }) })' : undefined,
  }],
})
await server.listen()
const url = `http://127.0.0.1:${server.httpServer.address().port}/`
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.addInitScript(() => {
    localStorage.setItem('paintfield.v1', JSON.stringify({ quality: 2, stats: 0, helmet: 1, motion: 70 }))
    const real = requestAnimationFrame.bind(window)
    let now = 0, held = false, queue = []
    performance.now = () => now
    window.requestAnimationFrame = (f) => queue.push(f)
    const run = (ms) => { now += ms; const q = queue; queue = []; for (const f of q) f(now) }
    const free = () => { if (!held) { run(1000 / 60); real(free) } }
    real(free)
    window.hold = () => { held = true }
    window.tick = () => new Promise((done) => real(() => { run(1000 / 60); real(() => done()) }))
  })
  await page.goto(url)
  await page.waitForTimeout(3500)
  // Title card: the game's own menu without its buttons.
  const style = await page.addStyleTag({ content: '#menu header,#menu footer,#home .actions{visibility:hidden!important}' })
  await page.screenshot({ path: path.join(work, 'title.png') })
  await style.evaluate((n) => n.remove())
  await page.click('#start')
  await page.waitForFunction(() => window.game?.match, {}, { timeout: 20000, polling: 50 })
  await page.evaluate(async (seed) => {
    hold()
    const { Pilot, seeded } = await import('/tools/visual/pilot.ts')
    const { match: m, sway } = game, native = Math.random
    window.log = { events: [], ears: [] }
    let rnd = seeded(seed)
    Math.random = rnd; m.reset(); Math.random = native; m.clock = 0
    const pilot = new Pilot(), step = m.step.bind(m), react = m.onEvent
    m.onEvent = (e) => {
      Math.random = native
      react(e)
      log.events.push({ t: m.clock, kind: e.kind, p: [...e.p], material: e.material, player: { id: e.player.id, speed: e.player.speed, prone: e.player.prone }, target: e.target && { id: e.target.id } })
      Math.random = rnd
    }
    m.step = (dt, input) => {
      Math.random = rnd
      const [dx, dy] = pilot.drive(m, input, dt)
      sway[0] = Math.max(-0.023, Math.min(0.023, sway[0] - dx * 0.065))
      sway[1] = Math.max(-0.024, Math.min(0.024, sway[1] - dy * 0.062))
      step(dt, input)
      Math.random = native
    }
  }, seed)
  const video = path.join(work, 'picture.mp4')
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', rate, '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p', video], { stdio: ['pipe', 'inherit', 'inherit'] })
  const closed = new Promise((r) => ff.on('close', r))
  const began = Date.now()
  let frames = 0, clock = 0, start = -1
  while (clock < to) {
    const s = await page.evaluate(async () => {
      await tick()
      const { match: m } = game, a = m.hero
      log.ears.push({ t: m.clock, eye: a.head, forward: a.forward, breath: 1 - a.energy })
      return { clock: m.clock, phase: m.phase, count: [m.count(0), m.count(1)], tags: a.tags, out: a.out }
    })
    clock = s.clock
    if (clock < from) continue
    if (start < 0) start = clock
    const shot = await page.screenshot({ type: 'jpeg', quality: 96 })
    if (!ff.stdin.write(shot)) await new Promise((r) => ff.stdin.once('drain', r))
    if (++frames % 300 === 0) console.log(frames, 'frames', clock.toFixed(1) + 's', JSON.stringify(s), ((Date.now() - began) / frames).toFixed(0) + ' ms/frame')
  }
  ff.stdin.end(); await closed
  // Replays the logged events through the game's audio engine, off line.
  const seconds = frames / rate
  const sound = await page.evaluate(async ([start, seconds]) => {
    const rate = 48000, c = new OfflineAudioContext(2, Math.ceil(rate * seconds), rate)
    window.AudioContext = function () { return c }
    const { AudioSpace } = await import('/src/engine/audio.ts'), { sound } = await import('/src/game/sounds.ts')
    const { woodland } = await import('/src/game/arena.ts'), { trace } = await import('/src/engine/physics.ts')
    const { boxes, perches } = woodland(), space = new AudioSpace()
    space.perches = perches
    space.blocked = (a, b) => !!trace(a, b.map((x, i) => x - a[i]), boxes, 0.02)
    space.start(); await space.ready
    const ears = log.ears.filter((e) => e.t >= start && e.t - start < seconds)
    let i = log.events.findIndex((e) => e.t >= start)
    const act = (e) => {
      space.listen(e.eye, e.forward, e.breath)
      for (; i >= 0 && i < log.events.length && log.events[i].t <= e.t; i++) {
        sound(space, log.events[i])
      }
    }
    act(ears[0])
    for (const e of ears.slice(1)) if (e.t > start) c.suspend(e.t - start).then(() => { act(e); return c.resume() })
    const b = await c.startRendering(), l = b.getChannelData(0), r = b.getChannelData(1), o = new Float32Array(l.length * 2)
    for (let k = 0; k < l.length; k++) { o[k * 2] = l[k]; o[k * 2 + 1] = r[k] }
    const bytes = new Uint8Array(o.buffer); let s = ''
    for (let k = 0; k < bytes.length; k += 32768) s += String.fromCharCode(...bytes.subarray(k, k + 32768))
    return btoa(s)
  }, [start, seconds])
  writeFileSync(path.join(work, 'sound.f32'), Buffer.from(sound, 'base64'))
  const card = 2.6, fade = 0.5
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', video, '-loop', '1', '-framerate', rate, '-t', card, '-i', path.join(work, 'title.png'),
    '-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', path.join(work, 'sound.f32'), '-filter_complex',
    `[1:v]scale=out_range=tv:out_color_matrix=bt709,format=yuv420p,setsar=1,fps=${rate},settb=1/${rate}[t];[0:v]scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p,setsar=1,fps=${rate},settb=1/${rate}[g];[g][t]xfade=transition=fade:duration=${fade}:offset=${(seconds - fade).toFixed(3)}[v];` +
    `[2:a]loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000,afade=t=out:st=${(seconds - 0.9).toFixed(3)}:d=0.9,apad=pad_dur=${card - fade}[a]`,
    '-map', '[v]', '-map', '[a]', '-shortest', '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'medium', '-crf', '17', '-maxrate', '20M', '-bufsize', '40M',
    '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-g', '120', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out])
  console.log(out, (seconds + card - fade).toFixed(1) + 's', '| errors:', errors.length ? errors.slice(0, 3).join('; ') : 'none')
} finally { await browser.close(); await server.close() }
process.exitCode = errors.length ? 1 : 0
