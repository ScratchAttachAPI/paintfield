// Turns the raw sculpts into the two detail levels used by the game.
// Usage: node simplify.mjs <raw folder> <public/assets> <meshoptimizer folder>
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
const [src, out, lib] = process.argv.slice(2).map((p) => path.resolve(p))
const { MeshoptSimplifier: opt } = await import(path.join(lib, 'meshopt_simplifier.module.js'))
await opt.ready
opt.useExperimentalFeatures = true // required by releases before 0.23
// Triangles near and far; one number when the part only exists up close.
const parts = {
  'gun-metal': [15000, 2000], 'gun-rubber': [8000, 1300], 'gun-steel': [4200, 500],
  'gun-accent': [1500, 260], 'gun-loader': [7000, 900],
  'hand-right': [7000, 900], 'guard-right': [2600, 1200], 'hand-left': [7000, 900],
  'guard-left': [2600, 1200], 'hand-open': [7000, 900], 'guard-open': [2600, 1200],
  helmet: [12000, 1700], 'helmet-lens': [1200, 260], 'helmet-seal': [3600, 600], 'helmet-badge': [500, 160],
  pods: [6000, 900], harness: [8000, 2600], armband: [2200, 320],
  sleeve: [6000], gauntlet: [4000], cuff: [1600], piping: [900], pod: [2600],
}
let bytes = 0
for (const [name, levels] of Object.entries(parts)) {
  const d = readFileSync(path.join(src, name + '.raw')),
    f = new Float32Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.length))
  const end = 1 + 8 * f[0], v = f.slice(1, end), i = new Uint32Array(f.slice(end))
  const attr = new Float32Array(f[0] * 5)
  for (let j = 0; j < f[0]; j++) attr.set(v.subarray(j * 8 + 3, j * 8 + 8), j * 5)
  const report = []
  levels.forEach((tris, level) => {
    const [t, error] = opt.simplifyWithAttributes(i, v, 8, attr, 5, [0.35, 0.35, 0.35, 0.12, 0.06], null, tris * 3, level ? 0.12 : 1, [])
    const [map, count] = opt.compactMesh(t), o = new Float32Array(count * 8)
    for (let j = 0; j < map.length; j++) if (map[j] < count) o.set(v.subarray(j * 8, j * 8 + 8), map[j] * 8)
    const file = new Float32Array(1 + o.length + t.length)
    file[0] = count; file.set(o, 1); file.set(t, 1 + o.length)
    writeFileSync(path.join(out, name + (level ? '-far' : '') + '.mesh'), file)
    bytes += file.byteLength
    report.push(`${t.length / 3} tris (error ${error.toFixed(4)})`)
  })
  console.log(name.padEnd(14), report.join(' | '))
}
console.log((bytes / 1e6).toFixed(1), 'MB')
