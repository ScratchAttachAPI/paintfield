import { type V, clamp, sub, add, scale, len } from './math'
export type Box = { p: V; half: V; material: number }
export type Hit = { t: number; n: V; box: Box }
// Slab intersection on a finite segment. t is a fraction of the simulation step.
export function trace(
  origin: V,
  delta: V,
  boxes: Box[],
  radius = 0,
): Hit | undefined {
  let best: Hit | undefined
  outer: for (const box of boxes) {
    let near = 0,
      far = best?.t ?? 1,
      face = 1
    for (let i = 0; i < 3; i++) {
      const o = box.p[i] - origin[i],
        s = box.half[i] + radius,
        d = delta[i]
      if (Math.abs(d) < 1e-8) {
        if (Math.abs(o) > s) continue outer
        continue
      }
      const a = (o - Math.sign(d) * s) / d,
        b = (o + Math.sign(d) * s) / d
      if (a > near) {
        near = a
        face = i
      }
      far = Math.min(far, b)
      if (near > far) continue outer
    }
    const n: V = [0, 0, 0]
    n[face] = -Math.sign(delta[face]) || 1
    best = { box, n, t: near }
  }
  return best
}
export function move(
  p: V,
  v: V,
  dt: number,
  boxes: Box[],
  radius = 0.31,
  height = 1.75,
) {
  const old = p[1]
  for (let i = 0; i < 3; i++) p[i] += v[i] * dt
  if (p[1] <= 0) {
    p[1] = 0
    v[1] = Math.max(v[1], 0)
  }
  for (const b of boxes) {
    const top = b.p[1] + b.half[1]
    if (p[1] >= top || p[1] + height <= b.p[1] - b.half[1]) continue
    const x = p[0] - b.p[0],
      z = p[2] - b.p[2]
    const dx = x - clamp(x, -b.half[0], b.half[0]),
      dz = z - clamp(z, -b.half[2], b.half[2])
    const d = Math.hypot(dx, dz)
    if (d >= radius) continue
    if (old >= top - 0.001 && v[1] <= 0) {
      p[1] = top
      v[1] = 0
      continue
    }
    if (d > 0) {
      p[0] += dx * (radius / d - 1)
      p[2] += dz * (radius / d - 1)
    }
  }
}
export function trajectory(
  velocity: V,
  dt: number,
  drag: number,
  gravity: number,
) {
  const next = sub(scale(velocity, 1 / (1 + drag * len(velocity) * dt)), [
    0,
    gravity * dt,
    0,
  ])
  return { velocity: next, delta: scale(add(velocity, next), dt * 0.5) }
}
