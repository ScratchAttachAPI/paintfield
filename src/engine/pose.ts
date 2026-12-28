import {
  add,
  sub,
  scale,
  rotate,
  identity,
  dot,
  unit,
  cross,
  len,
  clamp,
  type Basis,
  type V,
} from './math'
export type Pose = { p: V; b: Basis }
export const local = (p: V, b: Basis = identity): Pose => ({ p, b })
export const transform = (a: Pose, v: V) => add(a.p, rotate(a.b, v))
export const compose = (a: Pose, b: Pose) =>
  local(transform(a, b.p), b.b.map((x) => rotate(a.b, x)) as Basis)
export const atPivot = (pivot: V, to: V, b: Basis) =>
  local(sub(to, rotate(b, pivot)), b)
export const blend = (a: V, b: V, t: number) =>
  add(scale(a, 1 - t), scale(b, t))
export function smooth(x: number) {
  const t = clamp(x)
  return t * t * (3 - 2 * t)
}
export function rotation(from: V, to: V): Basis {
  const a = unit(from),
    b = unit(to)
  const axis = cross(a, b),
    k = 1 / Math.max(0.00001, 1 + dot(a, b))
  return identity.map((v) =>
    add(add(v, cross(axis, v)), scale(cross(axis, cross(axis, v)), k)),
  ) as Basis
}
export function alongZ(start: V, end: V, up: V = [0, 1, 0]): Basis {
  const z = unit(sub(end, start)),
    x = unit(cross(up, z))
  return [x, cross(z, x), z]
}
// A two-link chain with an explicit elbow pole and a soft reach limit.
export function reach(start: V, target: V, pole: V, l1: number, l2: number) {
  const delta = sub(target, start),
    axis = unit(delta)
  const dist = clamp(len(delta), Math.abs(l1 - l2) + 0.0001, l1 + l2 - 0.001)
  const rise = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
  const perpendicular = unit(sub(pole, scale(axis, dot(axis, pole))))
  return add(
    start,
    add(
      scale(axis, rise),
      scale(perpendicular, Math.sqrt(Math.max(0, l1 * l1 - rise * rise))),
    ),
  )
}
export function writePose(out: number[], a: Pose) {
  out.push(...a.b[0], 0, ...a.b[1], 0, ...a.b[2], 0, ...a.p, 1)
}
export function clipPose(
  clip: number[][][],
  bone: number,
  phase: number,
): Pose {
  const count = clip.length - 1,
    x = (phase - Math.floor(phase)) * count,
    i = Math.floor(x)
  const a = clip[i][bone],
    b = clip[i + 1][bone],
    t = x - i
  const s = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6] < 0 ? -1 : 1
  const q = [3, 4, 5, 6].map((n) => a[n] * (1 - t) + b[n] * s * t)
  const mag = Math.hypot(...q)
  const [u, v, w, r] = q.map((n) => n / mag)
  const basis: Basis = [
    [1 - 2 * (v * v + w * w), 2 * (u * v + w * r), 2 * (u * w - v * r)],
    [2 * (u * v - w * r), 1 - 2 * (u * u + w * w), 2 * (v * w + u * r)],
    [2 * (u * w + v * r), 2 * (v * w - u * r), 1 - 2 * (u * u + v * v)],
  ]
  return local([0, 1, 2].map((n) => a[n] * (1 - t) + b[n] * t) as V, basis)
}
// Blend around joint centers to keep the translating hips independent of rotation.
export function mixPose(a: Pose, b: Pose, pivot: V, t: number) {
  const x = unit(blend(a.b[0], b.b[0], t))
  const z = unit(cross(x, blend(a.b[1], b.b[1], t)))
  return atPivot(pivot, blend(transform(a, pivot), transform(b, pivot), t), [
    x,
    cross(z, x),
    z,
  ])
}
