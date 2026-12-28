// Converts glTF meshes (Poly Haven) to the engine's .mesh format, simplified.
// Usage: node meshes.mjs <downloads> <public/assets> <meshoptimizer folder>
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
const [src, out, lib] = process.argv.slice(2).map((p) => path.resolve(p))
const { MeshoptSimplifier: opt } = await import(path.join(lib, 'meshopt_simplifier.js'))
await opt.ready
function read(asset) {
  const dir = path.join(src, 'mod', asset),
    g = JSON.parse(readFileSync(path.join(dir, asset + '.gltf')))
  const bins = g.buffers.map((b) => readFileSync(path.join(dir, b.uri)))
  const get = (i) => {
    const a = g.accessors[i], v = g.bufferViews[a.bufferView]
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type]
    const T = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array }[a.componentType]
    const step = v.byteStride ?? n * T.BYTES_PER_ELEMENT, base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
    const o = new T(a.count * n), d = bins[v.buffer], w = T.BYTES_PER_ELEMENT
    for (let j = 0; j < a.count; j++) for (let k = 0; k < n; k++) {
      const at = base + j * step + k * w
      o[j * n + k] = w === 2 ? d.readUInt16LE(at) : T === Uint32Array ? d.readUInt32LE(at) : d.readFloatLE(at)
    }
    return o
  }
  return g.meshes.map((m) => {
    const p = m.primitives[0], pos = get(p.attributes.POSITION), nor = get(p.attributes.NORMAL), uv = get(p.attributes.TEXCOORD_0)
    const v = new Float32Array((pos.length / 3) * 8)
    for (let i = 0; i < pos.length / 3; i++) v.set([...pos.subarray(i * 3, i * 3 + 3), ...nor.subarray(i * 3, i * 3 + 3), ...uv.subarray(i * 2, i * 2 + 2)], i * 8)
    return { v, i: Uint32Array.from(get(p.indices)) }
  })
}
function write(name, list, tris, place = () => [0, 0, 0]) {
  const verts = [], idx = []
  list.forEach(({ v, i }, k) => {
    const attr = new Float32Array((v.length / 8) * 5)
    for (let j = 0; j < v.length / 8; j++) attr.set(v.subarray(j * 8 + 3, j * 8 + 8), j * 5)
    const [t] = tris && tris * 3 < i.length
      ? opt.simplifyWithAttributes(i, v, 8, attr, 5, [0.3, 0.3, 0.3, 0.6, 0.6], null, tris * 3, 0.2, ['Permissive']) : [i.slice()]
    const [map, count] = opt.compactMesh(t), base = verts.length / 8, o = new Float32Array(count * 8), d = place(k)
    for (let j = 0; j < map.length; j++) if (map[j] < count) {
      o.set(v.subarray(j * 8, j * 8 + 8), map[j] * 8)
      for (let a = 0; a < 3; a++) o[map[j] * 8 + a] += d[a]
    }
    for (const x of o) verts.push(x)
    for (const x of t) idx.push(x + base)
  })
  writeFileSync(path.join(out, name + '.mesh'), new Float32Array([verts.length / 8, ...verts, ...idx]))
  console.log(name, verts.length / 8, 'v', idx.length / 3, 'tris')
}
const rock = read('rock_moss_set_02'), branch = read('dry_branches_medium_01'), bark = read('bark_debris_01')
;[0, 1, 4].forEach((i, k) => write('rock' + k, [rock[i]], 1500))
branch.forEach((b, k) => write('branch' + k, [b], 900))
;[0, 2].forEach((i, k) => write('debris' + k, [bark[i]], 420))
const fern = read('fern_02')
write('fern_a', [fern[0]]); write('fern_b', [fern[3]])
const g = read('grass_medium_02')
write('grass_dry', [g[4], g[3]], 1100, (k) => [k * 0.13, 0, k * -0.11])
write('grass_dry_low', [g[2]], 420)
