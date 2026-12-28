import {
  type V,
  type Camera,
  add,
  sub,
  dot,
  clamp,
  damp,
  direction,
  rotate,
  turn,
} from '../engine/math'
import { DIVE, type Player } from './match'
// A camera strapped inside the helmet. The marker and the shots follow the
// player's aim at once; the head trails, bobs, tilts and shakes behind it.
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x))
class Spring {
  x = 0
  v = 0
  constructor(
    private stiffness: number,
    private friction: number,
  ) {}
  step(dt: number, goal = 0) {
    // Small substeps keep the spring stable on slow frames.
    const n = Math.ceil(dt / 0.008)
    for (let i = 0; i < n; i++) {
      this.v +=
        ((goal - this.x) * this.stiffness - this.v * this.friction) * (dt / n)
      this.x += this.v * (dt / n)
    }
    return this.x
  }
}
export type View = { helmet: number; motion: number; fov: number }
export class HeadCam {
  private who?: Player
  private yaw = 0
  private pitch = 0
  private tilt = new Spring(110, 15)
  private nod = new Spring(190, 17)
  private frameX = new Spring(130, 13)
  private frameY = new Spring(130, 13)
  private lastYaw = 0
  private lastPitch = 0
  private shots = 0
  private strides = 0
  private airborne = false
  private haze = 0
  look(a: Player, time: number, dt: number, view: View): Camera {
    const k = view.motion
    if (this.who !== a) {
      Object.assign(this, new HeadCam(), { who: a })
      this.yaw = this.lastYaw = a.yaw
      this.pitch = this.lastPitch = a.pitch
      this.shots = a.shots
      this.strides = Math.floor(a.stride / Math.PI)
    }
    const calm = 1 - 0.72 * a.ads
    // The neck catches up with the aim, never by more than a few degrees.
    const slack = 0.052 * k * calm
    this.yaw += wrap(a.yaw - this.yaw) * (1 - Math.exp(-17 * dt))
    this.pitch = damp(this.pitch, a.pitch, 19, dt)
    this.yaw = a.yaw - clamp(wrap(a.yaw - this.yaw), -slack, slack)
    this.pitch = a.pitch - clamp(a.pitch - this.pitch, -slack, slack)
    const rate = wrap(a.yaw - this.lastYaw) / dt,
      lift = (a.pitch - this.lastPitch) / dt
    this.lastYaw = a.yaw
    this.lastPitch = a.pitch
    const side = rotate(turn(a.yaw), [1, 0, 0]),
      lateral = dot(a.v, side)
    // Every footfall, shot and landing knocks the head.
    const steps = Math.floor(a.stride / Math.PI)
    if (steps !== this.strides && a.v[1] === 0 && a.prone < 0.3) {
      this.nod.v -= (0.05 + 0.2 * a.sprint) * clamp(a.speed / 3) * calm * k
      this.tilt.v += (steps % 2 ? 1 : -1) * (0.05 + 0.15 * a.sprint) * calm * k
    }
    this.strides = steps
    if (a.shots !== this.shots) {
      this.nod.v += 0.085 * k
      this.tilt.v += 0.16 * Math.sin(a.shots * 12.9898) * k * calm
    }
    this.shots = a.shots
    const air = a.v[1] !== 0
    if (this.airborne && !air) {
      this.nod.v -= (a.dive > 0 ? 2.5 : 0.6) * k
      if (a.dive > 0) this.tilt.v += 2.1 * k * (lateral < 0 ? -1 : 1)
    }
    this.airborne = air
    const lean =
      (clamp(-lateral * 0.0075, -0.034, 0.034) +
        clamp(-rate * 0.0095, -0.05, 0.05)) *
      calm
    let roll = this.tilt.step(dt, lean * k),
      nod = this.nod.step(dt)
    const walk = clamp(a.speed / 3) * calm * (1 - a.prone),
      run = a.sprint,
      s = a.stride
    const tired = 1 + 1.6 * (1 - a.energy)
    const hold = (0.0021 + 0.0008 * walk) * tired * (1 - 0.6 * a.ads) * k
    let yaw =
      this.yaw +
      hold * (Math.sin(time * 0.83) + 0.6 * Math.sin(time * 1.91 + 1.3)) +
      Math.sin(s) * (0.0035 + 0.009 * run) * walk * k
    let pitch =
      this.pitch +
      a.recoil * 0.0075 +
      nod +
      hold * (Math.sin(time * 2.15) + 0.5 * Math.sin(time * 1.27 + 0.4)) +
      Math.cos(s * 2 + 0.5) * (0.003 + 0.0085 * run) * walk * k
    roll +=
      hold * 0.8 * Math.sin(time * 0.61 + 2) +
      Math.sin(s + 0.3) * (0.004 + 0.012 * run) * walk * k
    if (a.prone > 0.02) {
      // Crawling rocks the shoulders from side to side.
      const crawl = clamp(a.speed / 0.9) * a.prone * k
      roll += Math.sin(s * 1.5) * 0.034 * crawl
      yaw += Math.cos(s * 1.5) * 0.013 * crawl
      if (a.dive > 0) {
        const t = clamp(1 - a.dive / DIVE)
        pitch -= 0.17 * Math.sin(Math.PI * clamp(t * 2.1)) * k
        roll += clamp(lateral * 0.03, -0.17, 0.17) * Math.sin(Math.PI * t) * k
      }
    }
    pitch = clamp(pitch, -1.5, 1.5)
    const breath = Math.sin(time * 2.15) * 0.0024 * tired
    const bob = rotate(turn(a.yaw), [
      Math.sin(s) * (0.013 + 0.011 * run) * walk,
      breath - Math.abs(Math.cos(s)) * (0.021 + 0.026 * run) * walk + a.landing,
      0,
    ])
    // Eyes sit ahead of the neck, so looking around also shifts them.
    const neck: V = [0, 0.075, -0.085]
    const swing = sub(rotate(turn(a.yaw, pitch, roll), neck), [0, 0.075, 0])
    const eye = add(add(a.head, bob), swing)
    eye[1] = Math.max(eye[1], a.p[1] + 0.17)
    // The shell is loose on the head and lags behind quick turns.
    const x = this.frameX.step(dt, clamp(-rate * 0.0042, -0.026, 0.026) * k),
      y = this.frameY.step(dt, clamp(lift * 0.004, -0.02, 0.02) * k - nod * 0.2)
    const puff = Math.max(0, Math.sin(time * 2.15)) ** 3
    this.haze = damp(
      this.haze,
      clamp(1.05 - a.energy) * (0.55 + 0.45 * puff),
      1.7,
      dt,
    )
    const bend = 0.21 * view.helmet
    const fov = view.fov - 11 * a.ads + 4 * a.sprint
    return {
      eye,
      yaw,
      pitch,
      roll,
      // The lens compresses the edges; render wider to keep the centre true.
      fov:
        (Math.atan(Math.tan((fov * Math.PI) / 360) * (1 + bend)) * 360) /
        Math.PI,
      lens: [bend, view.helmet, 0, 0],
      visor: [view.helmet, x, y, this.haze * view.helmet],
      aim: [a.yaw, a.pitch],
      rest: a.head,
    }
  }
}
// Where the aim falls on the bent image, in units of half the screen.
export function sight(a: Player, cam: Camera, ratio: number) {
  const [x, y, z] = turn(cam.yaw, cam.pitch, cam.roll),
    d = direction(a.yaw, a.pitch + a.recoil * 0.0075),
    t = Math.tan((cam.fov * Math.PI) / 360) * -dot(d, z)
  const u = dot(d, x) / t,
    v = -dot(d, y) / t
  const k = cam.lens?.[0] ?? 0
  let s = 1
  for (let i = 0; i < 8; i++)
    s =
      (1 + (k * ((u / s) ** 2 + (v / s) ** 2)) / (ratio * ratio + 1)) / (1 + k)
  return [u / s / ratio, v / s]
}
