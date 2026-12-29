// Simplifies scanned Poly Haven props and the raw tree wood into .mesh files.
// Usage: node scans.mjs <downloads/mod> <raw folder from trees.py> <public/assets> <meshoptimizer folder> [trees|props|athlete ...]
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
const [src, raw, out, lib] = process.argv.slice(2).map((p) => path.resolve(p))
const { MeshoptSimplifier: opt } = await import(path.join(lib, 'meshopt_simplifier.module.js'))
await opt.ready
opt.useExperimentalFeatures = true
function read(asset) {
  const dir = path.join(src, asset), g = JSON.parse(readFileSync(path.join(dir, asset + '.gltf')))
  const bins = g.buffers.map((b) => readFileSync(path.join(dir, b.uri)))
  const get = (i) => {
    const a = g.accessors[i], v = g.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type]
    const T = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array }[a.componentType]
    const at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), d = bins[v.buffer]
    return new T(d.buffer.slice(d.byteOffset + at, d.byteOffset + at + a.count * n * T.BYTES_PER_ELEMENT))
  }
  return Object.fromEntries(g.nodes.filter((n) => n.mesh !== undefined).map((n) => {
    const p = g.meshes[n.mesh].primitives[0].attributes, P = get(p.POSITION), N = get(p.NORMAL), U = get(p.TEXCOORD_0)
    const v = new Float32Array((P.length / 3) * 8)
    for (let i = 0; i < P.length / 3; i++) {
      v.set(P.subarray(i * 3, i * 3 + 3), i * 8); v.set(N.subarray(i * 3, i * 3 + 3), i * 8 + 3); v.set(U.subarray(i * 2, i * 2 + 2), i * 8 + 6)
    }
    return [n.name, { v, i: Uint32Array.from(get(g.meshes[n.mesh].primitives[0].indices)) }]
  }))
}
function readRaw(name) {
  const d = readFileSync(path.join(raw, name + '.raw')), f = new Float32Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.length))
  const end = 1 + 8 * f[0]
  return { v: f.slice(1, end), i: new Uint32Array(f.slice(end)) }
}
function light({ v, i }, tris, error = 0.05) {
  const attr = new Float32Array((v.length / 8) * 5)
  for (let j = 0; j < v.length / 8; j++) attr.set(v.subarray(j * 8 + 3, j * 8 + 8), j * 5)
  const t = tris * 3 < i.length ? opt.simplifyWithAttributes(i, v, 8, attr, 5, [0.3, 0.3, 0.3, 0.5, 0.5], null, tris * 3, error, [])[0] : i.slice()
  const [map, count] = opt.compactMesh(t), o = new Float32Array(count * 8)
  for (let j = 0; j < map.length; j++) if (map[j] < count) o.set(v.subarray(j * 8, j * 8 + 8), map[j] * 8)
  return { v: o, i: t }
}
const join = (list) => {
  const v = [], i = []
  for (const m of list) { const b = v.length / 8; for (const x of m.v) v.push(x); for (const x of m.i) i.push(x + b) }
  return { v, i }
}
// Seated on the ground and centred, whatever the pose of the scan.
const seat = (m, sink = 0, turn) => {
  if (turn) for (let j = 0; j < m.v.length; j += 8) for (const k of [0, 3]) [m.v[j + k], m.v[j + k + 1], m.v[j + k + 2]] = turn(m.v[j + k], m.v[j + k + 1], m.v[j + k + 2])
  let lo = [9, 9, 9], hi = [-9, -9, -9]
  for (let j = 0; j < m.v.length; j += 8) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], m.v[j + k]); hi[k] = Math.max(hi[k], m.v[j + k]) }
  const d = [(lo[0] + hi[0]) / 2, lo[1] + sink, (lo[2] + hi[2]) / 2]
  for (let j = 0; j < m.v.length; j += 8) for (let k = 0; k < 3; k++) m.v[j + k] -= d[k]
  return m
}
const write = (name, { v, i }) => {
  writeFileSync(path.join(out, name + '.mesh'), new Float32Array([v.length / 8, ...v, ...i]))
  console.log(name.padEnd(18), v.length / 8, 'v', i.length / 3, 'tris')
}
const jobs = {
  athlete() { write('athlete', light(readRaw('athlete'), 64000, 0.004)) },
  trees() {
    for (const t of ['tall0', 'tall1', 'young0', 'young1', 'young2']) {
      const tall = t.startsWith('tall')
      const limbs = ['branch', 'dead'].map((p) => readRaw(`${t}-${p}`))
      write(t + 'limb', join(limbs.map((m, k) => light(m, k ? 900 : 4200, 0.02))))
      write(t + 'limb-far', join(limbs.map((m, k) => light(m, k ? 300 : 900, 0.2))))
      if (tall) { const m = readRaw(t + '-trunk'); write(t + 'trunk', light(m, 9000, 0.01)); write(t + 'trunk-far', light(m, 900, 0.08)) }
    }
  },
  props() {
    const flat = (x, y, z) => [x, -z, y]
    write('stump', seat(light(read('tree_stump_01').tree_stump_01, 7000), 0.17))
    write('log', seat(light(read('dead_tree_trunk_02').dead_tree_trunk_02, 9000), 0.10))
    write('roots', seat(light(read('pine_roots').pine_roots_a, 5000), 0.03))
    write('tyre', seat(read('old_tyre').old_tyre, 0, flat))
    write('barrel', seat(read('barrel_03').barrel_03))
    write('drum', seat(read('Barrel_02').Barrel_02))
    const shrub = read('shrub_02')
    ;['a', 'd'].forEach((k, n) => write('shrub' + n, light(shrub['shrub_02_' + k], 3000)))
    const nettle = read('nettle_plant'), tall = ['tall_a', 'tall_b', 'medium_a'].map((k) => nettle[`nettle_plant_${k}_LOD0`])
    const patch = Array.from({ length: 5 }, (_, k) => {
      const m = light(tall[k % 3], 1100, 0.3), a = k * 2.4, r = 0.035 + 0.022 * k
      for (let j = 0; j < m.v.length; j += 8) for (const o of [0, 3]) { const [x, z] = [m.v[j + o], m.v[j + o + 2]]; m.v[j + o] = x * Math.cos(a) + z * Math.sin(a) + (o ? 0 : r * Math.cos(a * 1.7)); m.v[j + o + 2] = z * Math.cos(a) - x * Math.sin(a) + (o ? 0 : r * Math.sin(a * 1.7)) }
      return m
    })
    write('nettle', join(patch))
    const weed = read('weed_plant_02')
    ;['a', 'b'].forEach((k, n) => write('weed' + n, light(weed[`weed_plant_02_${k}_LOD0`], 900, 0.3)))
    // Short turf: a hand-sized tuft grown from the scanned blades.
    const blades = Object.entries(read('grass_bermuda_01')).filter(([n]) => /medium|small|flattened|dead/.test(n)).map(([, m]) => m)
    let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    for (const [name, count, spread] of [['turf', 64, 0.42], ['turf-far', 22, 0.42]]) {
      s = 7
      write(name, join(Array.from({ length: count }, () => {
        const b = blades[Math.floor(rnd() * blades.length)], a = rnd() * 6.28, d = spread * Math.sqrt(rnd()) * 0.5, q = rnd() * 6.28, k = (0.85 + rnd() * 0.7) * (count < 30 ? 1.5 : 1)
        const v = b.v.slice()
        for (let j = 0; j < v.length; j += 8) {
          const [x, y, z, nx, ny, nz] = v.subarray(j, j + 6)
          v.set([(x * Math.cos(a) + z * Math.sin(a)) * k + d * Math.cos(q), y * k, (z * Math.cos(a) - x * Math.sin(a)) * k + d * Math.sin(q), nx * Math.cos(a) + nz * Math.sin(a), ny, nz * Math.cos(a) - nx * Math.sin(a)], j)
        }
        return { v, i: b.i }
      })))
    }
  },
}
const wanted = process.argv.slice(6)
for (const [name, job] of Object.entries(jobs)) if (!wanted.length || wanted.includes(name)) job()
