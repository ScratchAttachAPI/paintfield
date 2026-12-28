// Plays a round through the player's own controls, for recording footage.
import { trace } from '../../src/engine/physics'
import { type V, add, sub, len, unit, scale, dot, clamp, direction } from '../../src/engine/math'
import type { Match, Player, Controls } from '../../src/game/match'
export function seeded(seed: number) {
  let t = seed >>> 0
  return () => {
    t = (t + 0x6d2b79f5) >>> 0
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x))
export class Pilot {
  route: V[] = []
  think = 0
  turn: [number, number] = [0, 0]
  target?: Player
  seen = 0
  calm = 0
  burst = 0
  rest = 0
  low = 0
  over = 0
  offset = [0, 0]
  dives = 0
  lastDive = -9
  leg = 0
  t = 0
  drive(m: Match, input: Controls, dt: number) {
    const a = m.hero
    input.keys.clear()
    input.fire = input.aim = false
    if (a.out || m.phase === 'ready') return [0, 0]
    this.t += dt
    const eye = add(a.head, [0, -0.065, 0])
    this.think -= dt
    const sees = (b: Player) => {
      const d = sub(add(b.head, [0, -0.12, 0]), eye)
      return dot(unit(d), a.forward) > 0.42 && len(d) < 30 && !trace(eye, d, m.boxes, 0.02)
    }
    if (this.think <= 0) {
      this.think = 0.09
      const list = m.players.filter((b) => b.team && !b.out && sees(b))
        .sort((x, y) => len(sub(x.p, a.p)) - len(sub(y.p, a.p)))
      const next = this.target && (this.target.out || list.includes(this.target)) ? this.target : list[0]
      if (next !== this.target) { this.seen = 0; const w = () => (Math.random() - 0.5) * 0.11; this.offset = [w(), w() * 0.5] }
      this.target = next
    }
    // People keep firing for a moment after the hit.
    if (this.target?.out) this.over += dt
    if (this.over > 0.38) { this.target = undefined; this.calm = this.over = 0 }
    const b = this.target
    this.seen += dt
    this.calm = b ? 0 : this.calm + dt
    // Where to go: two planned covers, then the nearest opponent.
    const legs: V[] = [[2.4, 0, 10.2], [-3, 0, 7.4]]
    if (!this.route.length && !b) {
      let goal = legs[this.leg]
      if (goal && len(sub(goal, a.p)) < 1) goal = legs[++this.leg]
      if (!goal) {
        const foe = m.players.filter((q) => q.team && !q.out)
          .sort((x, y) => len(sub(x.p, a.p)) - len(sub(y.p, a.p)))[0]
        if (foe) goal = foe.p
      }
      if (goal) this.route = m.nav.path(a.p, goal).slice(0, this.leg < legs.length ? 99 : 7)
    }
    let wish: V = [0, 0, 0]
    while (this.route.length) {
      const d = sub(this.route[0], a.p); d[1] = 0
      if (len(d) < 0.45) { this.route.shift(); continue }
      wish = unit(d); break
    }
    const ahead = this.route[Math.min(2, this.route.length - 1)]
    let yaw = a.yaw, pitch = -0.03, stiff = 6.5
    if (b) {
      const d = sub(add(b.head, [0, b.prone > 0.4 ? -0.05 : -0.24, 0]), eye), dist = len(d)
      const flight = Math.expm1(0.016 * dist) / (0.016 * m.options.velocity)
      const aim = add(add(d, scale(b.v, flight)), [0, 4.9 * flight * flight - 0.008 * dist, 0])
      yaw = Math.atan2(aim[0], -aim[2]); pitch = Math.asin(unit(aim)[1]); stiff = 11
      // The first shots miss a little and are walked onto the target.
      const settle = Math.exp(-this.seen * 1.5)
      yaw += this.offset[0] * settle; pitch += this.offset[1] * settle
      input.aim = dist > 6 && this.seen > 0.12
    } else if (ahead) {
      const d = sub(ahead, a.p)
      yaw = Math.atan2(d[0], -d[2]) + 0.22 * Math.sin(this.t * 1.1)
    }
    // A damped spring with a little tremor turns the head like a hand would.
    const error = [wrap(yaw - a.yaw), pitch - a.pitch]
    const moved: number[] = []
    for (const i of [0, 1]) {
      this.turn[i] += (error[i] * stiff * stiff - 2 * stiff * this.turn[i]) * dt
      this.turn[i] = clamp(this.turn[i], -6, 6)
      moved.push(this.turn[i] * dt + (0.0022 * Math.sin(this.t * (5.1 + 2.3 * i)) + 0.0014 * Math.sin(this.t * 11.7 + i)) * dt * 6)
    }
    a.yaw += moved[0]
    a.pitch = clamp(a.pitch + moved[1], -1.4, 1.4)
    if (b) {
      this.rest -= dt
      if (this.seen > 0.24 && this.rest <= 0 && Math.hypot(...error) < 0.06 && !a.reload && a.dive <= 0) {
        input.fire = true
        this.burst += dt
        if (this.burst > 0.95) { this.burst = 0; this.rest = 0.2 }
      }
      // Keep drifting sideways while exposed.
      wish = scale(direction(a.yaw + Math.PI / 2), Math.sin(this.t * 1.7) > 0 ? 1 : -1)
      if (this.seen > 1.2) this.route = []
    }
    const f = direction(a.yaw), r = direction(a.yaw + Math.PI / 2)
    const press = (k: string, on: boolean) => on && input.keys.add(k)
    if (!a.down || a.dive > 0) {
      press('KeyW', dot(wish, f) > 0.38); press('KeyS', dot(wish, f) < -0.38)
      press('KeyD', dot(wish, r) > 0.38); press('KeyA', dot(wish, r) < -0.38)
      press('ShiftLeft', !b && this.calm > 0.5 && dot(wish, f) > 0.8 && a.energy > 0.2)
    }
    const leap = (dir: V) => !trace(add(a.p, [0, 0.45, 0]), scale(dir, 3), m.boxes, 0.32)
    if (!a.down && a.v[1] === 0 && this.t - this.lastDive > 7 && len(wish) > 0.5 && a.energy > 0.3 && leap(wish)) {
      const arriving = !b && a.sprint > 0.7 && this.leg < 2 && legs[this.leg] && len(sub(legs[this.leg], a.p)) < 3.6
      const surprised = b && this.seen < 0.35 && this.seen > 0.12 && len(sub(b.p, a.p)) > 7 && this.dives < 4
      if (arriving || surprised) { input.keys.add('KeyX'); this.lastDive = this.t; this.dives++; this.low = 1.5 }
    }
    if (a.down && a.dive <= 0) {
      this.low -= dt * (b ? 0.45 : 1)
      if (this.low <= 0) input.keys.add('KeyX')
    }
    if (a.ammo < 84 && this.calm > 0.45 && !a.reload && !a.down) input.keys.add('KeyR')
    return moved
  }
}
