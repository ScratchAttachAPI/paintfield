import {
  type V,
  add,
  sub,
  len,
  clamp,
  damp,
  direction,
  dot,
  unit,
  scale,
} from '../engine/math'
import type { Player } from './match'
import { trace, type Box } from '../engine/physics'
import type { Navigation } from '../engine/navigation'

// Each pairing describes a sheltered position and a point from which to peek.
// The opposite team uses the same lanes after a half turn.
type Post = [number, number, number, number]
const back: Post = [3, 15, 1, 15],
  weak: Post = [-4, 15, -1, 15]
const center: Post = [2, 9, 0, 9],
  left: Post = [-3, 7, -1, 7]
const wing: Post = [-11, 13, -8.5, 13],
  right: Post = [11, 13, 8.5, 13]
const flank: Post = [-11, 5, -8, 5],
  far: Post = [11, 5, 8, 5]
const hut: Post = [-1, 2.5, -3, 2.5],
  spool: Post = [6, 7, 5, 7]
const routes: Post[][] = [
  [back, weak, center, left, hut, far],
  [wing, flank, left, hut, center],
  [right, far, spool, center, hut],
  [weak, left, flank, hut, center],
  [back, center, spool, far, hut],
]
export class Tactics {
  post = 0
  peek = false
  timer = 0
  deadline = 0
  shots = 0
  aimMemory = -1
  noise?: V
  noiseTime = 0
  exposure = 0
  prone = 0
  constructor(public role: number) {
    this.deadline = [22, 11, 9, 14, 8][role] + Math.random() * 5
    this.timer = 1.6 + Math.random() * 1.4
  }
}
function face(a: Player, yaw: number, pitch: number, dt: number) {
  const angle = yaw - a.yaw
  const error = Math.atan2(Math.sin(angle), Math.cos(angle))
  a.yaw += clamp(error * dt * 13, -dt * 5.4, dt * 5.4)
  a.pitch = damp(a.pitch, pitch, 10, dt)
  return Math.abs(error)
}
export function decide(
  a: Player,
  dt: number,
  players: Player[],
  nav: Navigation,
  boxes: Box[],
  skill: number,
  remaining: number,
  velocity: number,
  fire: (dir: V) => void,
  onDive = () => {},
) {
  const rnd = Math.random,
    brain = a.brain,
    side = a.team ? -1 : 1
  const route = routes[brain.role]
  const pressure = remaining < 22 || a.aliveTime > 53 + brain.role * 3
  const relative = (x: number, z: number): V => [side * x, 0, side * z]
  const enemySkill = a.team === 1 ? [0.65, 1.4, 1.51][skill] : 0.45
  brain.noiseTime -= dt
  a.think -= dt
  a.reaction -= dt
  a.search -= dt
  const advance = () => {
    brain.post++
    brain.peek = false
    brain.timer = 1.2 + rnd() * 1.4
    brain.deadline = a.aliveTime + 7 + rnd() * 7
    a.route = []
  }
  if (
    a.aliveTime >= brain.deadline &&
    (!a.target || a.aliveTime > brain.deadline + 3)
  )
    advance()
  const [x, z, px, pz] = route[brain.post % route.length]
  const shelter = relative(x, z)
  const lookout = relative(px, pz)
  let goal = brain.peek ? lookout : shelter
  const near = len(sub(a.p, goal)) < 0.57
  if (!pressure && near) {
    brain.timer -= dt
    if (brain.timer <= 0) {
      brain.peek = !brain.peek
      brain.timer = brain.peek ? 1.45 + rnd() * 1.53 : 1.52 + rnd() * 2.78
      a.route = []
      goal = brain.peek ? lookout : shelter
    }
  }
  const duck = !pressure && !brain.peek && len(sub(a.p, shelter)) < 1.22
  a.stance(duck ? 1.08 : 1.56, 10, dt)
  if (a.down && a.dive <= 0) {
    brain.prone -= dt
    if (brain.prone <= 0) a.down = false
  }
  const dive = (dir: V, rest: number) => {
    // Never leap into a wall.
    if (trace(add(a.p, [0, 0.45, 0]), scale(dir, 2.6), boxes, 0.3)) return
    if (!a.dash(dir)) return
    brain.prone = rest
    a.route = []
    onDive()
  }
  if (a.think <= 0) {
    a.think = 0.11 + rnd() * 0.093
    let nearest = 25 + enemySkill * 3.4,
      best: Player | undefined
    const eye = add(a.head, [0, -0.065, 0])
    for (const b of players) {
      if (b.out || b.team === a.team) continue
      const d = sub(add(b.head, [0, -0.085, 0]), eye),
        dist = len(d)
      if (dist > nearest || (dist > 2.6 && dot(d, a.forward) < 0.25 * dist))
        continue
      if (trace(eye, d, boxes, 0.02)) continue
      best = b
      nearest = dist
    }
    if (best) {
      if (a.target !== best) {
        const familiar = brain.aimMemory === best.id && a.search > 0
        a.reaction =
          (familiar ? 0.27 : 0.79) +
          rnd() * 0.44 -
          enemySkill * (familiar ? 0.063 : 0.248)
        brain.shots = 0
        // Caught in the open: drop out of the line of fire and shoot from there.
        if (pressure && nearest > 8 && rnd() < [0.1, 0.22, 0.32][skill])
          dive(
            direction(a.yaw + (rnd() < 0.5 ? 1 : -1) * Math.PI * 0.5),
            1.8 + rnd() * 1.8,
          )
      }
      a.lastSeen = [...best.p]
      brain.aimMemory = best.id
      a.search = 4.4
    }
    a.target = best
    if (!a.route.length) {
      if (pressure) {
        const chase =
          a.search > 0
            ? a.lastSeen
            : brain.noiseTime > 0
              ? brain.noise
              : undefined
        a.route = nav.path(
          a.p,
          chase ?? relative(rnd() * 23 - 11.5, -(5 + rnd() * 12)),
        )
      } else if (len(sub(a.p, goal)) > 0.57) {
        a.route = nav.path(a.p, goal)
        if (a.route.length) a.route[a.route.length - 1] = goal
      }
    }
  }
  let motion: V = [0, 0, 0]
  if (a.route.length) {
    const delta = sub(a.route[0], a.p)
    delta[1] = 0
    if (len(delta) < 0.265) a.route.shift()
    else
      motion = scale(
        unit(delta),
        brain.peek && !pressure ? 2.44 : 3.13 + enemySkill * 0.18,
      )
  }
  const b = a.target
  const eye = add(a.head, [0, -0.065, 0])
  const visible = b && !b.out && !trace(eye, sub(b.head, eye), boxes, 0.009)
  if (b && visible) {
    brain.exposure += dt
    const d = sub(add(b.head, [0, -0.139, 0]), eye),
      distance = len(d)
    const flight = Math.expm1(0.016 * distance) / (0.016 * velocity)
    const aim = add(add(d, scale(b.v, flight * (0.28 + 0.23 * enemySkill))), [
      0,
      4.3 * flight * flight,
      0,
    ])
    const err = face(
      a,
      Math.atan2(aim[0], -aim[2]),
      Math.asin(unit(aim)[1]),
      dt,
    )
    if (err < 0.092 && a.reaction <= 0 && a.cool <= 0 && !a.reload && !duck) {
      const allies = players.filter(
        (o) => o !== a && !o.out && o.team === a.team,
      )
      if (
        !trace(
          eye,
          d,
          allies.map((o) => o.box),
          0.044,
        )
      ) {
        const spread =
          (0.147 - enemySkill * 0.042) *
          (1 + 3 / Math.max(0.8, distance)) *
          (1 + 0.12 * a.speed)
        fire(
          direction(
            a.yaw + (rnd() - 0.5) * spread,
            a.pitch + (rnd() - 0.5) * spread,
          ),
        )
        brain.shots++
        a.cool = brain.shots % 3 ? 0.196 : 1.2 + rnd() * 0.81
      }
    }
    if (pressure) {
      motion = scale(
        direction(a.yaw + Math.PI * 0.5),
        Math.sin(a.aliveTime * 2 + a.id) * 1.7,
      )
    } else if (brain.peek && (brain.shots >= 3 || brain.exposure > 2.45)) {
      brain.peek = false
      brain.timer = 1.65 + rnd() * 2.83
      brain.shots = 0
      brain.exposure = 0
      a.route = nav.path(a.p, shelter)
      const home = sub(shelter, a.p),
        gap = len(home)
      if (gap > 1.5 && gap < 3.8 && rnd() < [0.14, 0.26, 0.34][skill])
        dive(unit(home), 0.7 + rnd() * 1.3)
    }
  } else {
    brain.exposure = 0
    const look =
      a.search > 0 ? a.lastSeen : brain.noiseTime > 0 ? brain.noise : undefined
    const gaze = look
      ? sub(look, a.p)
      : len(motion) > 0.4 && !brain.peek
        ? motion
        : relative(-x * 0.45, -14)
    face(
      a,
      Math.atan2(gaze[0], -gaze[2]) +
        0.24 * Math.sin(a.aliveTime * 1.45 + a.id) * (look ? 0 : 1),
      0,
      dt,
    )
  }
  if (a.dive > 0) return
  if (a.prone > 0.4) motion = scale(motion, 0.3)
  for (const i of [0, 2]) a.v[i] = damp(a.v[i], motion[i], 11, dt)
}
