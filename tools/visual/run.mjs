// Usage: node tools/visual/run.mjs --label before [--root path] [--quality 1,2]
//      [--only 1-start,4-backlight] [--no-shots] [--no-perf] [--count 90] [--ablate no-shadow|no-volume|no-pcss|no-ssr|no-occlusion|geometry-only] [--res 1920x1080]
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const opt = (k, d) => {
  const i = args.indexOf('--' + k)
  return i < 0 ? d : args[i + 1]
}
const has = (k) => args.includes('--' + k)
const root = path.resolve(opt('root', path.join(here, '../..')))
const label = opt('label', 'antes')
const qualities = opt('quality', '2').split(',').map(Number)
const out = path.join(here, 'captures', label)
const [width, height] = opt('res', '1920x1080').split('x').map(Number)
await mkdir(out, { recursive: true })

const html =
  '<!doctype html><body style="margin:0;overflow:hidden">' +
  '<canvas style="display:block;width:100vw;height:100vh"></canvas>' +
  `<script type="module" src="/@fs${encodeURI(path.join(here, 'stage.js'))}"></script>`
const server = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  cacheDir: path.join(tmpdir(), 'paintfield-stage-' + createHash('md5').update(root).digest('hex').slice(0, 8)),
  server: {
    port: 0,
    host: '127.0.0.1',
    hmr: false,
    fs: { allow: [root, here] },
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  plugins: [
    {
      name: 'stage',
      configureServer(s) {
        s.middlewares.use('/__stage', (_, res) => {
          res.setHeader('Content-Type', 'text/html')
          res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
          res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp')
          res.end(html)
        })
      },
    },
  ],
})
await server.listen()
const url = `http://127.0.0.1:${server.httpServer.address().port}/__stage`
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const report = { label, root, date: new Date().toISOString(), results: {} }
try {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 1,
  })
  page.on('console', (m) => m.type() === 'error' && !m.location().url.endsWith('favicon.ico') && console.log('ERROR', m.text()))
  page.on('pageerror', (e) => console.log('ERROR', e.message))
  await page.goto(url + (opt('ablate') ? '?ablate=' + opt('ablate') : ''))
  await Promise.race([
    page.waitForFunction(() => window.ready, {}, { timeout: 40000 }),
    new Promise((_, no) => page.once('pageerror', no)),
  ])
  report.info = await page.evaluate(() => stage.info())
  report.browser = browser.version()
  console.log(JSON.stringify(report.info), report.browser)
  const names = (await page.evaluate(() => stage.names)).filter(
    (n) => !opt('only') || opt('only').split(',').includes(n),
  )
  for (const q of qualities)
    for (const name of names) {
      const key = `${name}-q${q}`
      const entry = (report.results[key] = {})
      if (!has('no-shots')) {
        const marks = name.includes('dive') ? [19, 30, 42, 50, 70, 140] : name.includes('motion') ? [60, 61, 62, 63, 150] : [47]
        const shot = await page.evaluate(
          ([n, q, marks]) => stage.shoot(n, q, 1, marks),
          [name, q, marks],
        )
        entry.hash = []
        for (const [i, img] of shot.images.entries()) {
          const data = Buffer.from(img.split(',')[1], 'base64')
          const file = marks.length > 1 ? `${key}-f${marks[i]}` : key
          await writeFile(path.join(out, file + '.png'), data)
          entry.hash.push(createHash('md5').update(data).digest('hex').slice(0, 10))
        }
      }
      if (!has('no-perf'))
        Object.assign(
          entry,
          await page.evaluate(
            ([n, q, c]) => stage.measure(n, q, 1, c),
            [name, q, +opt('count', 90)],
          ),
        )
      const f = (s) => (s ? `${s.p50}/${s.p95}/${s.max}` : '-')
      console.log(
        key.padEnd(20),
        entry.size?.join('x') ?? '',
        'CPU', f(entry.cpu), '| GPU', f(entry.gpu), '| passes',
        entry.passes?.join(' ') ?? '', '| inst', entry.instances ?? '',
        '|', entry.hash?.join(' ') ?? '',
      )
    }
  await writeFile(path.join(out, 'metrics.json'), JSON.stringify(report, null, 1))
} finally {
  await browser.close()
  await server.close()
}
