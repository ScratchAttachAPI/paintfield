export type V = [number, number, number]
export const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const scale = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s]
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const len = (a: V) => Math.sqrt(dot(a, a))
export const unit = (a: V) => scale(a, 1 / (len(a) || 1))
export const clamp = (x: number, min = 0, max = 1) =>
  Math.max(min, Math.min(max, x))
export const damp = (a: number, b: number, k: number, dt: number) =>
  a + (b - a) * (1 - Math.exp(-k * dt))
export const direction = (yaw: number, pitch = 0): V => [
  Math.sin(yaw) * Math.cos(pitch),
  Math.sin(pitch),
  -Math.cos(yaw) * Math.cos(pitch),
]
export const up: V = [0, 1, 0]
export const identity: Basis = [[1, 0, 0], up, [0, 0, 1]]
export type Basis = [V, V, V]
export function basis(forward: V, vertical: V = up): Basis {
  const right = unit(cross(forward, vertical))
  return [right, cross(right, forward), scale(forward, -1)]
}
export function turn(yaw = 0, pitch = 0, roll = 0): Basis {
  const [x, y, z] = basis(direction(yaw, pitch))
  return [
    add(scale(x, Math.cos(roll)), scale(y, Math.sin(roll))),
    sub(scale(y, Math.cos(roll)), scale(x, Math.sin(roll))),
    z,
  ]
}
export function rotate(b: Basis, v: V): V {
  return add(add(scale(b[0], v[0]), scale(b[1], v[1])), scale(b[2], v[2]))
}
export function random(seed: number) {
  return () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}
type Four = [number, number, number, number]
export type Camera = {
  eye: V
  yaw: number
  pitch: number
  fov: number
  roll?: number
  // Barrel distortion, half-shutter motion blur.
  lens?: Four
  // Helmet frame: presence, offset in x and y, condensation.
  visor?: Four
  // Where the equipment points when the head is still catching up.
  aim?: [number, number]
  // Dust and gas: centre and radius, then strength (negative for white gas).
  puffs?: { p: V; r: number; k: number }[]
  // Paint on the goggles: place on the lens, size (negative for team two), fade.
  splats?: Four[]
  rest?: V
}
