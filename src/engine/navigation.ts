import { add, sub, len, type V } from './math'
import { trace, type Box } from './physics'
// Uniform walk grid with clearance for a standing capsule.
export class Navigation {
  nodes: V[] = []
  links: number[][] = []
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
      }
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
