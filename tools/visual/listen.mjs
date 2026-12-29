// Renders the sound of a simulated round to a WAV file, without a video, and reports its level.
// Usage: node tools/visual/listen.mjs <out.wav> [--seed 7] [--level 1] [--seconds 40]
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { spawnSync } from 'node:child_process'
const args = process.argv.slice(2), out = args[0] ?? 'round.wav'
const opt = (k, d) => (args.includes('--' + k) ? +args[args.indexOf('--' + k) + 1] : d)
// Two copies at once can stall on the shared module cache.
setTimeout(() => { console.error('No result after 60 s'); process.exit(1) }, 60000).unref()
const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage(), errors = []
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/blank', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
  await page.goto(server.resolvedUrls.local[0] + 'blank')
  const { data, count } = await page.evaluate(async ([seed, level, seconds]) => {
    const { Match } = await import('/src/game/match.ts'), { woodland } = await import('/src/game/arena.ts')
    const { trace } = await import('/src/engine/physics.ts'), { Pilot, seeded } = await import('/tools/visual/pilot.ts')
    const { AudioSpace } = await import('/src/engine/audio.ts'), { sound } = await import('/src/game/sounds.ts')
    const rate = 48000, c = new OfflineAudioContext(2, rate * seconds, rate)
    window.AudioContext = function () { return c }
    const { boxes, perches } = woodland(), space = new AudioSpace()
    space.perches = perches
    space.blocked = (a, b) => !!trace(a, b.map((x, i) => x - a[i]), boxes, 0.02)
    Math.random = seeded(seed)
    const m = new Match(boxes, { duration: 120, velocity: 84, difficulty: level }), pilot = new Pilot(), count = {}
    const input = { keys: new Set(), fire: false, aim: false }
    m.onEvent = (e) => { count[e.kind] = (count[e.kind] ?? 0) + 1; sound(space, e) }
    space.start(); space.volume = 0.68; await space.ready
    const turn = (n) => {
      for (let i = 0; i < 2; i++) { pilot.drive(m, input, 0.01); m.step(0.01, input) }
      space.listen(m.hero.head, m.hero.forward, 1 - m.hero.energy, !m.hero.out)
      if ((n + 1) * 0.02 < seconds - 0.05) c.suspend((n + 1) * 0.02).then(() => { turn(n + 1); c.resume() })
    }
    turn(0)
    const b = await c.startRendering(), l = b.getChannelData(0), r = b.getChannelData(1), o = new Float32Array(l.length * 2)
    for (let k = 0; k < l.length; k++) { o[k * 2] = l[k]; o[k * 2 + 1] = r[k] }
    const bytes = new Uint8Array(o.buffer); let s = ''
    for (let k = 0; k < bytes.length; k += 32768) s += String.fromCharCode(...bytes.subarray(k, k + 32768))
    return { data: btoa(s), count }
  }, [opt('seed', 7), opt('level', 1), opt('seconds', 40)])
  const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', '-', '-af', 'ebur128=peak=true', out], { input: Buffer.from(data, 'base64') })
  console.log(out, JSON.stringify(count), '\n' + r.stderr.toString().split('Summary:')[1])
  console.log('errors:', errors.length ? errors.slice(0, 4) : 'none')
} finally { await browser.close(); await server.close() }
