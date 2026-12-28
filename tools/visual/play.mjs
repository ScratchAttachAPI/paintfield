// Plays a few seconds of a real match and reports fps and the worst frames.
// Usage: node tools/visual/play.mjs [--root path] [--quality 1,2] [--seconds 8] [--shot prefix]
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const args = process.argv.slice(2)
const opt = (k, d) => (args.includes('--' + k) ? args[args.indexOf('--' + k) + 1] : d)
const root = path.resolve(opt('root', path.join(path.dirname(fileURLToPath(import.meta.url)), '../..')))
const server = await createServer({
  root, configFile: false, logLevel: 'error',
  cacheDir: path.join(tmpdir(), 'paintfield-play-' + createHash('md5').update(root).digest('hex').slice(0, 8)),
  server: { port: 0, host: '127.0.0.1', hmr: false },
})
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let failed = false
try {
  for (const quality of opt('quality', '1,2').split(',').map(Number)) {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
    const p = await context.newPage()
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await p.addInitScript((quality) =>
      localStorage.setItem('paintfield.v1', JSON.stringify({ quality, stats: 1, muted: 1, difficulty: 0 })), quality)
    await p.goto(`http://127.0.0.1:${server.httpServer.address().port}/`)
    if (opt('shot')) {
      await p.waitForTimeout(3500)
      await p.screenshot({ path: opt('shot') + '-menu.png' })
    }
    await p.click('#start')
    await p.waitForFunction(() => !document.getElementById('reticle').hidden && !document.getElementById('game').hidden, {}, { timeout: 20000 })
    await p.evaluate(() => {
      window.frames = []
      let last = performance.now()
      const f = (t) => { frames.push(t - last); last = t; requestAnimationFrame(f) }
      requestAnimationFrame(f)
    })
    await p.keyboard.down('w')
    for (let i = 0; i < +opt('seconds', 8) * 4; i++) {
      await p.mouse.move(960 + 200 * Math.sin(i / 3), 540)
      if (i === 6) await p.keyboard.up('w')
      if (i % 5 === 0) await p.mouse.down()
      if (i % 5 === 2) await p.mouse.up()
      await p.waitForTimeout(250)
      if (opt('shot') && [3, 14, 26].includes(i)) await p.screenshot({ path: `${opt('shot')}-${i}.png` })
    }
    const f = (await p.evaluate(() => frames)).slice(2).sort((a, b) => a - b)
    const q = (x) => f[Math.floor(x * (f.length - 1))].toFixed(1)
    console.log(`quality ${quality}: ${(1000 / (f.reduce((a, b) => a + b) / f.length)).toFixed(1)} average fps | ms p50 ${q(.5)} p95 ${q(.95)} p99 ${q(.99)} worst ${q(1)} | ${await p.locator('#monitor').innerText()} | errors: ${errors.length ? errors.join('; ') : 'none'}`)
    failed ||= errors.length > 0
    await context.close()
  }
} finally { await browser.close(); await server.close() }
process.exitCode = failed ? 1 : 0
