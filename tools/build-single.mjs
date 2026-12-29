import { readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const dist = path.resolve('dist')
const assetsDir = path.join(dist, 'assets')

async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const file = path.join(directory, entry.name)
      return entry.isDirectory() ? files(file) : [file]
    }),
  )
  return nested.flat()
}

const mime = new Map([
  ['avif', 'image/avif'],
  ['webp', 'image/webp'],
  ['svg', 'image/svg+xml'],
  ['png', 'image/png'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['ogg', 'audio/ogg'],
  ['woff2', 'font/woff2'],
  ['woff', 'font/woff'],
  ['mesh', 'application/octet-stream'],
  ['skin', 'application/octet-stream'],
  ['bin', 'application/octet-stream'],
  ['json', 'application/json'],
])

function dataUrl(file, bytes) {
  const ext = path.extname(file).slice(1).toLowerCase()
  return `data:${mime.get(ext) || 'application/octet-stream'};base64,${bytes.toString('base64')}`
}

let html = await readFile(path.join(dist, 'index.html'), 'utf8')
const assetMap = {}

for (const file of await files(assetsDir)) {
  const name = path.basename(file)
  if (/\.(?:css|js|map)$/i.test(name)) continue
  assetMap[name] = dataUrl(file, await readFile(file))
}

const styleLinks = [...html.matchAll(/<link[^>]+rel=["']stylesheet["'][^>]*>/gi)]
for (const [tag] of styleLinks) {
  const href = tag.match(/href=["']([^"']+)["']/)?.[1]
  if (!href) continue
  let css = await readFile(path.join(dist, href.replace(/^\/|^\.\//, '')), 'utf8')
  for (const [name, url] of Object.entries(assetMap)) {
    css = css.replaceAll(`/assets/${name}`, url).replaceAll(`assets/${name}`, url)
  }
  html = html.replace(tag, () => `<style>${css}</style>`)
}

const scriptTags = [...html.matchAll(/<script[^>]+src=["']([^"']+\.js)["'][^>]*><\/script>/gi)]
for (const match of scriptTags) {
  const tag = match[0]
  const src = match[1]
  const file = path.join(dist, src.replace(/^\/|^\.\//, ''))
  const js = (await readFile(file, 'utf8')).replace(/<\/script/gi, '<\\/script')
  html = html.replace(tag, () => `<script type="module">${js}</script>`)
}

const symbol = await readFile(path.join(dist, 'symbol.svg'))
assetMap['symbol.svg'] = dataUrl('symbol.svg', symbol)
html = html.replaceAll('/symbol.svg', assetMap['symbol.svg'])
html = html.replace(/<link[^>]+rel=["']icon["'][^>]*>/gi, '')
html = html.replace(/<link[^>]+rel=["']preload["'][^>]*>/gi, '')

const embeddedAssets = Object.entries(assetMap)
  .map(([name, url]) => `<template data-asset="${name}">${url}</template>`)
  .join('')
const bridge = `<script>
(() => {
  let assets;
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const index = url.indexOf('/assets/');
    if (index >= 0) {
      const name = decodeURIComponent(url.slice(index + 8).split(/[?#]/)[0]);
      assets ??= new Map([...document.querySelectorAll('template[data-asset]')].map((node) => [node.dataset.asset, node]));
      const asset = assets.get(name);
      if (asset) return originalFetch(asset.content.textContent, init);
    }
    return originalFetch(input, init);
  };
})();
</script>`
html = html.replace('<head>', () => `<head>\n${bridge}`)
html = html.replace('</body>', () => `${embeddedAssets}\n</body>`)

await writeFile(path.join(dist, 'index.html'), html)
console.log(`Built standalone dist/index.html (${Math.round(Buffer.byteLength(html) / 1024 / 1024)} MB)`)
