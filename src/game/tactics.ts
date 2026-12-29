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

export type Skill = {
  // Seconds from sight to trigger for a new opponent, and for an expected one.
  react: number
  recall: number
  // First aiming error in radians, how fast it is corrected (1/s), what remains.
  aim: number
  settle: number
  spread: number
  // Share of the target's movement that is anticipated.
  lead: number
  // Sight range in metres, and the cosine of half the field of view.
  range: number
  cone: number
  // Scales the distance at which footsteps are heard.
  hearing: number
  burst: number
  rest: number
  // Near misses it takes to pin the bot down.
  nerve: number
  // Seconds until team mates learn about a sighting; Infinity: they never do.
  call: number
  // Appetite for moving around the opponent instead of trading shots.
  flank: number
  // Chance of keeping fire on a place where an opponent has hidden.
  pin: number
  dive: number
  // Bots of a team that may fire at one opponent at the same time.
  focus: number
}
// Easy, normal, hard, expert.
export const skills: Skill[] = [
  {
    react: 1,
    recall: 0.7,
    aim: 0.2,
    settle: 0.8,
    spread: 0.3,
    lead: 0.2,
    range: 19,
    cone: 0.42,
    hearing: 0.45,
    burst: 2,
    rest: 1.8,
    nerve: 0.8,
    call: Infinity,
    flank: 0,
    pin: 0.15,
    dive: 0.06,
    focus: 1,
  },
  {
    react: 0.72,
    recall: 0.46,
    aim: 0.15,
    settle: 1.3,
    spread: 0.2,
    lead: 0.45,
    range: 22,
    cone: 0.3,
    hearing: 0.8,
    burst: 3,
    rest: 1.2,
    nerve: 1,
    call: 1.8,
    flank: 0.55,
    pin: 0.5,
    dive: 0.18,
    focus: 2,
  },
  {
    react: 0.48,
    recall: 0.34,
    aim: 0.115,
    settle: 2,
    spread: 0.15,
    lead: 0.7,
    range: 25,
    cone: 0.22,
    hearing: 1,
    burst: 4,
    rest: 0.85,
    nerve: 1.2,
    call: 0.9,
    flank: 0.9,
    pin: 0.75,
    dive: 0.28,
    focus: 3,
  },
  {
    react: 0.36,
    recall: 0.24,
    aim: 0.08,
    settle: 3.2,
    spread: 0.125,
    lead: 0.9,
    range: 28,
    cone: 0.15,
    hearing: 1.2,
    burst: 5,
    rest: 0.6,
    nerve: 1.5,
    call: 0.45,
    flank: 1.1,
    pin: 0.85,
    dive: 0.34,
    focus: 4,
  },
]
// The player's own team keeps one level, whatever the opponents' level is.
export const mates: Skill = {
  ...skills[1],
  react: 0.76,
  aim: 0.16,
  spread: 0.21,
}

export type Contact = { id: number; p: V; v: V; time: number; known: number }
// What a team has seen and which cover it uses.
export class Squad {
  contacts = new Map<number, Contact>()
  claims = new Map<number, V>()
}
export type World = {
  players: Player[]
  nav: Navigation
  boxes: Box[]
  squad: Squad
  skill: Skill
  clock: number
  remaining: number
  velocity: number
  fire: (dir: V) => void
  dive: () => void
  reload: () => void
}
type Spot = { p: V; peek: V }
// Preferred side of the field for each of the five roles.
const lanes = [0, -9.5, 9.5, -5, 5]

export class Tactics {
  spot?: Spot
  // Hidden behind the spot, looking out of it, on the way, or closing in.
  state: 'move' | 'hide' | 'peek' | 'hunt' = 'move'
  timer = 0
  stage = 0
  peeks = 0
  shots = 0
  burst = 0
  exposure = 0
  stuck = 0
  prone = 0
  fear = 0
  scared = 0
  burnt: V[] = []
  // Aiming error that shrinks while the target stays in view.
  error: [number, number] = [0, 0]
  wobble: [number, number] = [0, 0]
  track: V = [0, 0, 0]
  noise?: V
  noiseTime = 0
  firing = 0
  // Opponents this bot has seen itself, with the time.
  saw = new Map<number, number>()
  constructor(public role: number) {}
  // A sound gives a rough position.
  hear(p: V, blur: number, seconds: number) {
    this.noise = add(p, [
      (Math.random() - 0.5) * blur,
      0,
      (Math.random() - 0.5) * blur,
    ])
    this.noise[1] = 0
    this.noiseTime = seconds
  }
  // A ball went past or struck the cover next to the head.
  scare(from: V, amount: number) {
    this.fear = Math.min(3, this.fear + amount)
    this.scared = 0.8
    if (this.noiseTime < 1.5) this.hear(from, 3.5, 3)
  }
}
const flat = (a: V, b: V) => Math.hypot(a[0] - b[0], a[2] - b[2])
const at = (p: V, y: number): V => [p[0], y, p[2]]
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x))
// Whether a line reaches the target, or the cover right in front of it.
function reaches(from: V, to: V, boxes: Box[], slack: number) {
  const d = sub(to, from),
    hit = trace(from, d, boxes, 0.02)
  return !hit || (1 - hit.t) * len(d) < slack
}
// Whether a crouching body, shoulders included, is out of sight from an eye.
function covered(eye: V, p: V, boxes: Box[]) {
  const d = unit([p[0] - eye[0], 0, p[2] - eye[2]])
  for (const k of [0, -0.33, 0.33])
    if (
      !trace(
        eye,
        sub([p[0] - d[2] * k, 1.12, p[2] + d[0] * k], eye),
        boxes,
        0.02,
      )
    )
      return false
  return true
}
function face(
  a: Player,
  yaw: number,
  pitch: number,
  dt: number,
  speed: number,
) {
  const error = wrap(yaw - a.yaw)
  a.yaw += clamp(error * dt * 13, -dt * speed, dt * speed)
  a.pitch = damp(a.pitch, pitch, 11, dt)
  return Math.abs(error)
}
// Before the first contact, opponents are assumed near their own back line.
function likely(a: Player): V[] {
  const side = a.team ? -1 : 1
  return [
    [0, 0, -side * 15.4],
    [lanes[a.brain.role] * side * 0.7, 0, -side * 13],
  ]
}
// Picks cover that hides from every known threat and still offers a view.
function seek(
  a: Player,
  w: World,
  threats: V[],
  reach: number,
  panic = false,
): Spot | undefined {
  const { nav, boxes, squad, skill } = w,
    brain = a.brain,
    side = a.team ? -1 : 1
  const main = threats[0]
  // Without contact the team moves up the field in steps.
  const front = side * (12.5 - Math.min(5, brain.stage) * 4.2),
    lane = lanes[brain.role] * side
  const eyes = (threats.length ? threats.slice(0, 2) : likely(a)).map((t) =>
    at(t, 1.5),
  )
  const friends = w.players.filter(
    (b) => b !== a && !b.out && b.team === a.team,
  )
  const list: { p: V; i: number; s: number }[] = []
  for (const i of nav.cover) {
    const p = nav.nodes[i],
      travel = flat(p, a.p)
    if (travel > reach) continue
    let s = -travel * (panic ? 0.9 : 0.16) + Math.random() * 1.1
    if (main) {
      const d = flat(p, main)
      if (d < 4.5) s -= 5
      s -= Math.abs(d - (10.5 - brain.stage * 0.8)) * 0.22
      if (skill.flank && !panic) {
        // The wider the angle to a team mate's line of fire, the better.
        const mine = Math.atan2(p[0] - main[0], p[2] - main[2])
        let open = 0
        for (const b of friends)
          if (flat(b.p, main) < 22)
            open = Math.max(
              open,
              1 -
                Math.cos(mine - Math.atan2(b.p[0] - main[0], b.p[2] - main[2])),
            )
        s += Math.min(1.2, open) * 2.4 * skill.flank
      }
    } else s -= Math.abs(p[2] - front) * 0.42 + Math.abs(p[0] - lane) * 0.2
    for (const b of friends) {
      const c = squad.claims.get(b.id)
      if (flat(p, c ?? b.p) < 2) s -= 6
    }
    for (const b of brain.burnt) if (flat(p, b) < 1.8) s -= 3.5
    list.push({ p, i, s })
  }
  list.sort((x, y) => y.s - x.s)
  let best: Spot | undefined,
    top = -Infinity
  for (const c of list.slice(0, 18)) {
    let s = c.s
    eyes.forEach((e, k) => {
      if (!covered(e, c.p, boxes)) s -= k ? 3 : 7
    })
    // Rise over the edge, or lean out to a neighbouring node.
    const sight = eyes[0]
    let peek: V | undefined
    if (reaches(at(c.p, 1.5), sight, boxes, 2.4)) peek = at(c.p, 0)
    else
      for (const j of nav.links[c.i]) {
        const q = nav.nodes[j]
        if (reaches(at(q, 1.5), sight, boxes, 2.4)) {
          peek = at(q, 0)
          break
        }
      }
    if (!peek) s -= 3
    if (s > top) {
      top = s
      best = { p: at(c.p, 0), peek: peek ?? at(c.p, 0) }
    }
  }
  return best
}

export function decide(a: Player, dt: number, w: World) {
  const { players, nav, boxes, squad, skill, clock } = w,
    rnd = Math.random,
    brain = a.brain,
    side = a.team ? -1 : 1
  brain.noiseTime -= dt
  brain.timer -= dt
  brain.scared -= dt
  brain.firing -= dt
  a.think -= dt
  a.reaction -= dt
  a.search -= dt
  if (brain.scared <= 0) brain.fear = Math.max(0, brain.fear - dt * 0.75)
  const alive = (team: number) =>
    players.reduce((n, b) => n + +(b.team === team && !b.out), 0)
  const eye = add(a.head, [0, -0.065, 0])

  // Knowledge: own sightings at once, those of the team after a call.
  const known: Contact[] = []
  for (const c of squad.contacts.values()) {
    if (players[c.id].out || clock - c.time > 9) continue
    if (c.known <= clock || clock - (brain.saw.get(c.id) ?? -99) < 9)
      known.push(c)
  }
  known.sort(
    (x, y) =>
      flat(x.p, a.p) +
      (clock - x.time) * 2 -
      flat(y.p, a.p) -
      (clock - y.time) * 2,
  )
  const heard = brain.noiseTime > 0 ? brain.noise : undefined
  const threats = known.map((c) => c.p)
  if (!threats.length && heard) threats.push(heard)
  const focus = known[0]

  const go = (to: V, careful: boolean) => {
    const eyes = (threats.length ? threats.slice(0, 2) : likely(a)).map((t) =>
      at(t, 1.5),
    )
    a.route = careful
      ? nav.safest(a.p, to, (p) => {
          let d = 0
          for (const e of eyes)
            if (!trace(e, sub(at(p, 1.2), e), boxes, 0.02))
              d += 1.2 + 1.6 * skill.flank
          return d
        })
      : nav.path(a.p, to)
    if (a.route.length) a.route[a.route.length - 1] = at(to, 0.65)
    else if (flat(a.p, to) < 1.6) a.route = [at(to, 0.65)]
  }
  const settle = (reach: number, panic = false) => {
    const spot = seek(a, w, threats, reach, panic)
    if (!spot) return
    brain.spot = spot
    brain.state = 'move'
    brain.peeks = 0
    brain.stuck = 0
    squad.claims.set(a.id, spot.p)
    go(spot.p, !panic)
  }
  const dive = (dir: V, rest: number) => {
    // Never leap into a wall.
    if (trace(add(a.p, [0, 0.45, 0]), scale(dir, 2.6), boxes, 0.3)) return
    if (!a.dash(dir)) return
    brain.prone = rest
    w.dive()
  }
  if (a.down && a.dive <= 0) {
    brain.prone -= dt
    if (brain.prone <= 0) a.down = false
  }

  // Look around a few times per second.
  if (a.think <= 0) {
    a.think = 0.09 + rnd() * 0.07
    let nearest = skill.range,
      best: Player | undefined
    for (const b of players) {
      if (b.out || b.team === a.team) continue
      const d = sub(add(b.head, [0, -0.085, 0]), eye),
        dist = len(d)
      // Someone low and still is easy to miss, someone running is not.
      const plain = dist * (b.prone > 0.5 ? 1.45 : b.speed > 3.4 ? 0.85 : 1)
      if (
        plain > nearest ||
        (dist > 2.6 && dot(d, a.forward) < skill.cone * dist)
      )
        continue
      if (trace(eye, d, boxes, 0.02)) continue
      best = b
      nearest = plain
    }
    if (best) {
      const old = squad.contacts.get(best.id),
        fresh = !old || clock - old.time > 3
      squad.contacts.set(best.id, {
        id: best.id,
        p: [...best.p],
        v: [...best.v],
        time: clock,
        known: fresh ? clock + skill.call * (0.8 + rnd() * 0.5) : old.known,
      })
      brain.saw.set(best.id, clock)
      if (a.target !== best) {
        // Expecting someone there makes the reaction shorter.
        const expected = focus && flat(focus.p, best.p) < 4
        a.reaction =
          (expected ? skill.recall : skill.react) * (0.8 + rnd() * 0.5)
        const turn = rnd() * Math.PI * 2,
          size = skill.aim * (0.55 + rnd() * 0.7) * (expected ? 0.75 : 1)
        brain.error = [Math.cos(turn) * size, Math.sin(turn) * size * 0.5]
        brain.track = [0, 0, 0]
        brain.burst = 0
        const open = brain.state === 'move' || brain.state === 'hunt'
        if (open && nearest > 8 && rnd() < skill.dive)
          dive(
            direction(a.yaw + (rnd() < 0.5 ? 1 : -1) * Math.PI * 0.5),
            1.2 + rnd() * 1.6,
          )
      }
      a.lastSeen = [...best.p]
      a.search = 5
    }
    a.target = best
    // Cut the corners of a grid route where there is room.
    while (
      a.route.length > 1 &&
      flat(a.route[1], a.p) < 3.4 &&
      !trace(
        at(a.p, 0.65),
        sub(at(a.route[1], 0.65), at(a.p, 0.65)),
        boxes,
        0.35,
      )
    )
      a.route.shift()
  }

  // Decide what to do next.
  const own = alive(a.team),
    foes = alive(1 - a.team)
  const late = w.remaining < 24 || a.aliveTime > 70 + brain.role * 4
  const rush = late || (foes === 1 && own > 2 && a.aliveTime > 14)
  const pinned = brain.fear >= skill.nerve
  const seen = a.target && !a.target.out
  if (rush && brain.state !== 'hunt' && !pinned) {
    brain.state = 'hunt'
    brain.timer = 0
    squad.claims.delete(a.id)
  }
  if (brain.state === 'hunt') {
    if (pinned && !late) settle(6, true)
    else if (brain.timer <= 0 || !a.route.length) {
      brain.timer = 1.4 + rnd() * 0.8
      const goal =
        threats[0] ?? ([rnd() * 23 - 11.5, 0, -side * (3 + rnd() * 14)] as V)
      if (flat(goal, a.p) > 1.4) go(goal, !late && skill.flank > 0)
    }
  } else if (!brain.spot) settle(brain.stage ? 13 : 9)
  else if (brain.state === 'move') {
    if (flat(a.p, brain.spot.p) < 0.42) {
      brain.state = 'hide'
      a.route = []
      brain.timer = 0.6 + rnd() * (seen ? 0.7 : 2)
    } else if (!a.route.length) go(brain.spot.p, true)
    else if (
      pinned &&
      brain.scared > 0.75 &&
      flat(a.p, brain.spot.p) > 3 &&
      !a.down
    ) {
      // Fire in the open: the nearest shelter beats the planned one.
      brain.burnt = [brain.spot.p]
      settle(6, true)
      const home = brain.spot ? sub(brain.spot.p, a.p) : undefined
      if (home && len(home) > 1.6 && len(home) < 4.4 && rnd() < skill.dive * 2)
        dive(unit(home), 0.5 + rnd() * 0.8)
    }
  } else if (brain.state === 'hide') {
    if (a.ammo < 34 && !a.reload) w.reload()
    // A threat that walked around the cover makes it useless.
    const bare =
      focus &&
      clock - focus.time < 1.2 &&
      !covered(at(focus.p, 1.5), a.p, boxes)
    if (bare && !seen && brain.peeks) settle(10)
    else if (brain.timer <= 0 && !pinned && !a.reload) {
      const enough = brain.peeks >= (threats.length ? 2 + (brain.role & 1) : 1)
      if (enough) {
        brain.burnt = [brain.spot.p, ...brain.burnt].slice(0, 3)
        brain.stage++
        settle(threats.length ? 12 : 14)
      } else {
        brain.state = 'peek'
        brain.peeks++
        brain.exposure = 0
        brain.shots = 0
        brain.timer = 1 + rnd() * 1.1
      }
    }
  } else {
    brain.exposure += dt
    const spent =
      brain.shots >= skill.burst * 2 || brain.exposure > 2.6 - skill.flank * 0.6
    if (
      pinned ||
      a.reload ||
      a.ammo < 6 ||
      spent ||
      (brain.timer <= 0 && !seen && brain.firing <= 0)
    ) {
      brain.state = 'hide'
      a.route = []
      brain.timer =
        (1.3 + rnd() * 2.3) * (0.6 + skill.rest * 0.5) +
        Math.min(1.6, brain.fear * 0.7)
      const gap = flat(brain.spot.p, a.p)
      if (pinned && gap > 1.3 && rnd() < skill.dive)
        dive(unit(sub(at(brain.spot.p, 0), at(a.p, 0))), 0.6 + rnd())
    }
  }

  // Move.
  const hiding = brain.state === 'hide',
    peeking = brain.state === 'peek'
  let motion: V = [0, 0, 0]
  const pace = 3.35 + skill.flank * 0.45
  const target = hiding ? brain.spot?.p : peeking ? brain.spot?.peek : undefined
  if (target) {
    const d = sub(at(target, 0), at(a.p, 0))
    if (len(d) > 0.14)
      motion = scale(unit(d), Math.min(hiding ? 3.2 : 2.3, len(d) * 5))
  } else if (a.route.length) {
    const d = sub(at(a.route[0], 0), at(a.p, 0))
    if (len(d) < 0.3) a.route.shift()
    else motion = scale(unit(d), pace)
    // Blocked by a team mate or a corner: plan again.
    brain.stuck = a.speed < 0.45 && len(motion) > 1 ? brain.stuck + dt : 0
    if (brain.stuck > 0.9) {
      brain.stuck = 0
      a.route = []
      if (brain.state === 'move' && rnd() < 0.6) settle(12)
    }
  }
  if (brain.state === 'hunt' && seen) {
    // Face to face there is no cover: keep moving sideways while firing.
    const sway = Math.sin(a.aliveTime * 2.1 + a.id * 1.7) > 0 ? 1 : -1
    motion = scale(direction(a.yaw + Math.PI * 0.5), sway * 2.3)
  }
  const near = brain.spot && flat(a.p, brain.spot.p) < 1.1
  a.stance(
    (hiding && near) || (pinned && !motion.some(Math.abs)) ? 1.05 : 1.56,
    10,
    dt,
  )

  // Look and fire.
  const b = a.target,
    visible = b && !b.out && !trace(eye, sub(b.head, eye), boxes, 0.009)
  const engaged = b
    ? players.filter(
        (o) =>
          o !== a &&
          !o.out &&
          o.team === a.team &&
          o.target === b &&
          o.brain.firing > 0,
      ).length
    : 0
  // Remains of the aiming error: a slow wander, stronger under fire.
  const shake = skill.spread * 0.3 * (1 + brain.fear * 0.5)
  for (const i of [0, 1] as const)
    brain.wobble[i] +=
      (-brain.wobble[i] * 2.4 + (rnd() - 0.5) * shake * 46) * dt
  const shoot = (distance: number, tight: number, burst: number) => {
    const mates = players.filter((o) => o !== a && !o.out && o.team === a.team)
    const line = scale(a.forward, Math.min(distance, 40))
    if (
      trace(
        eye,
        line,
        mates.map((o) => o.box),
        0.07,
      )
    )
      return
    const spread =
      tight *
      (1 + 1.4 / Math.max(0.8, distance)) *
      (1 + 0.16 * a.speed) *
      (1 + brain.fear * 0.35)
    w.fire(
      direction(
        a.yaw + (rnd() - 0.5) * spread,
        a.pitch + (rnd() - 0.5) * spread,
      ),
    )
    brain.shots++
    brain.burst++
    brain.firing = 0.9
    const pause = brain.burst % burst === 0
    a.cool = pause ? skill.rest * (0.75 + rnd() * 0.6) : 0.15 + rnd() * 0.05
  }
  const drop = (distance: number) => {
    const flight = Math.expm1(0.016 * distance) / (0.016 * w.velocity)
    return { flight, fall: 4.4 * flight * flight }
  }
  if (b && visible) {
    const chest = add(b.head, [0, b.prone > 0.4 ? -0.05 : -0.32, 0]),
      open = !trace(eye, sub(chest, eye), boxes, 0.009)
    const d = sub(open ? chest : add(b.head, [0, -0.06, 0]), eye),
      distance = len(d),
      { flight, fall } = drop(distance)
    // The movement of the target is read with a delay.
    for (const i of [0, 2])
      brain.track[i] = damp(brain.track[i], b.v[i], 2 + skill.lead * 5, dt)
    const aim = add(add(d, scale(brain.track, flight * skill.lead)), [
      0,
      fall,
      0,
    ])
    const fade = Math.exp(-skill.settle * dt)
    if (a.reaction < 0.15)
      brain.error = [brain.error[0] * fade, brain.error[1] * fade]
    const err = face(
      a,
      Math.atan2(aim[0], -aim[2]) + brain.error[0] + brain.wobble[0],
      Math.asin(unit(aim)[1]) + (brain.error[1] + brain.wobble[1]) * 0.6,
      dt,
      4.6 + skill.flank * 2,
    )
    const crowded = engaged >= skill.focus && distance > 6
    if (
      err < 0.09 &&
      a.reaction <= 0 &&
      a.cool <= 0 &&
      !a.reload &&
      a.eye > 0.3 &&
      !crowded &&
      a.dive <= 0
    )
      shoot(distance, skill.spread, skill.burst)
  } else {
    // Keep the head of a hidden opponent down while the others move.
    const c = focus && clock - focus.time < 5.5 ? focus : undefined
    const look = c?.p ?? heard ?? (a.search > 0 ? a.lastSeen : undefined)
    const travel = len(motion) > 0.6 && !peeking && !hiding
    let yaw: number,
      pitch = 0
    if (look && (!travel || clock - (c?.time ?? -9) < 2)) {
      const d = sub(at(look, c ? 1.25 : 1.4), eye),
        distance = len(d),
        up = add(d, [0, drop(distance).fall, 0])
      yaw = Math.atan2(up[0], -up[2]) + brain.wobble[0] * 1.5
      pitch = Math.asin(unit(up)[1])
      const err = Math.abs(wrap(yaw - a.yaw))
      const willing =
        peeking && c && Math.sin(c.time * 91 + a.id * 7) * 0.5 + 0.5 < skill.pin
      if (
        willing &&
        err < 0.08 &&
        a.cool <= 0 &&
        !a.reload &&
        a.ammo > 30 &&
        distance > 4 &&
        reaches(eye, at(look, 1.25), boxes, 2.6)
      )
        shoot(distance, skill.spread * 1.5 + 0.03, skill.burst + 1)
    } else {
      const gaze = travel ? motion : ([-a.p[0] * 0.3, 0, -side * 14] as V)
      yaw =
        Math.atan2(gaze[0], -gaze[2]) +
        0.34 * Math.sin(a.aliveTime * 1.3 + a.id) * (travel ? 0.7 : 1)
    }
    face(a, yaw, pitch, dt, 4.6 + skill.flank * 2)
  }
  if (a.dive > 0) return
  if (a.prone > 0.4) motion = scale(motion, 0.3)
  for (const i of [0, 2]) a.v[i] = damp(a.v[i], motion[i], 10, dt)
}
