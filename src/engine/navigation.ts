import { add, sub, len, type V } from './math'
import { trace, type Box } from './physics'
// Uniform walk grid with clearance for a standing capsule.
export class Navigation {
  nodes: V[] = []
  links: number[][] = []
  // Nodes beside something tall and wide enough to hide a crouching player.
  cover: number[] = []
  constructor(
    private boxes: Box[],
    width: number,
    depth: number,
  ) {
    const ids = new Map<string, number>()
    for (let x = -width; x <= width; x++)
      for (let z = -depth; z <= depth; z++) {
        const p: V = [x, 0.65, z]
        if (trace(p, [0, 0.62, 0], boxes, 0.39)) continue
        const i = this.nodes.length
        this.nodes.push(p)
        this.links.push([])
        ids.set([x, z].join(), i)
        for (const [a, b] of [
          [-1, 0],
          [0, -1],
          [-1, -1],
          [-1, 1],
        ]) {
          const j = ids.get([x + a, z + b].join())
          if (j !== undefined && !trace(p, [a, 0, b], boxes, 0.37)) {
            this.links[j].push(i)
            this.links[i].push(j)
          }
        }
        for (const b of boxes) {
          const top = b.p[1] + b.half[1]
          if (top < 1.1 || top > 5 || b.p[1] - b.half[1] > 0.4) continue
          if (Math.max(b.half[0], b.half[2]) < 0.55) continue
          const dx = Math.max(0, Math.abs(x - b.p[0]) - b.half[0]),
            dz = Math.max(0, Math.abs(z - b.p[2]) - b.half[2])
          if (Math.hypot(dx, dz) < 1.02) {
            this.cover.push(i)
            break
          }
        }
      }
  }
  // Cheapest route when some ground is dangerous: danger adds metres to a node.
  safest(from: V, to: V, danger: (p: V) => number) {
    const start = this.nearest(from),
      end = this.nearest(to),
      cost = new Float64Array(this.nodes.length).fill(Infinity),
      price = new Float64Array(this.nodes.length).fill(-1),
      prev = new Int32Array(this.nodes.length).fill(-1),
      goal = this.nodes[end]
    // Buckets of a quarter metre are precise enough and need no heap.
    const buckets: number[][] = [[start]]
    cost[start] = 0
    prev[start] = start
    for (let k = 0; k < buckets.length; k++) {
      const list = buckets[k]
      if (!list) continue
      for (let n = 0; n < list.length; n++) {
        const a = list[n]
        if (a === end) {
          k = buckets.length
          break
        }
        const p = this.nodes[a]
        if (Math.floor((cost[a] + this.gap(p, goal)) * 4) < k) continue
        for (const b of this.links[a]) {
          const q = this.nodes[b]
          if (price[b] < 0) price[b] = danger(q)
          const c = cost[a] + Math.hypot(p[0] - q[0], p[2] - q[2]) + price[b]
          if (c >= cost[b] - 1e-9) continue
          cost[b] = c
          prev[b] = a
          const slot = Math.max(k, Math.floor((c + this.gap(q, goal)) * 4))
          ;(buckets[slot] ??= []).push(b)
        }
      }
    }
    const route: V[] = []
    if (prev[end] < 0) return route
    for (let a = end; a !== start; a = prev[a]) route.push(this.nodes[a])
    return route.reverse()
  }
  private gap(a: V, b: V) {
    return Math.hypot(a[0] - b[0], a[2] - b[2])
  }
  private nearest(p: V) {
    let best = 0,
      min = Infinity
    this.nodes.forEach((n, i) => {
      const d = len(sub(p, n))
      if (d < min) {
        best = i
        min = d
      }
    })
    return best
  }
  path(from: V, to: V) {
    const start = this.nearest(from),
      end = this.nearest(to),
      queue = [start]
    const prev = new Int32Array(this.nodes.length).fill(-1)
    prev[start] = start
    for (let i = 0; i < queue.length && prev[end] < 0; i++) {
      const a = queue[i]
      for (const b of this.links[a])
        if (prev[b] < 0) {
          prev[b] = a
          queue.push(b)
        }
    }
    if (prev[end] < 0) return []
    const route: V[] = []
    let a = end
    while (a !== start) {
      route.push(this.nodes[a])
      a = prev[a]
    }
    route.push(this.nodes[start])
    const p = add(from, [0, 0.65, 0])
    while (
      route.length > 1 &&
      !trace(p, sub(route[route.length - 2], p), this.boxes, 0.34)
    )
      route.pop()
    return route.reverse()
  }
}
