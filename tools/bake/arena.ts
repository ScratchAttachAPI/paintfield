// Exports the arena volumes for the indirect light bake.
import { readFileSync, writeFileSync } from 'node:fs'
import { woodland } from '../../src/game/arena'
import { Shape } from '../../src/engine/geometry'
const { world, boxes } = woodland()
const radius = (name: string) => {
  const b = readFileSync('public/assets/' + name + 'leaf.mesh')
  const f = new Float32Array(b.buffer, b.byteOffset, b.length / 4)
  let s = 0, y0 = 99, y1 = 0
  for (let i = 0; i < f[0]; i++) {
    const [x, y, z] = f.subarray(1 + i * 8, 4 + i * 8)
    s += Math.hypot(x, z); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
  }
  return [(s / f[0]) * 1.45, y0, y1]
}
const kind: Record<number, number[]> = {
  [Shape.TallLeaf]: radius('tall0'), [Shape.TallBLeaf]: radius('tall1'),
  [Shape.YoungLeaf]: radius('young0'), [Shape.YoungBLeaf]: radius('young1'), [Shape.YoungCLeaf]: radius('young2'),
}
const trees = world.items.filter((i) => kind[i.shape]).map((i) => {
  const [r, a, b] = kind[i.shape], sx = Math.hypot(i.data[0], i.data[2]), sy = i.data[5]
  return [i.p[0], i.p[1] + ((a + b) / 2) * sy, i.p[2], r * sx, ((b - a) / 2) * sy]
})
writeFileSync(process.argv[2], JSON.stringify({ boxes: boxes.slice(1), trees }))
console.log(boxes.length, 'volumes', trees.length, 'copas', kind)
