import { Match } from '../src/game/match'
import { woodland } from '../src/game/arena'
import { random, add, sub, len, clamp } from '../src/engine/math'
import { trace } from '../src/engine/physics'
const { boxes } = woodland()
// Reproducible difficulty probe. Hold the centre lane and track the first
// unobstructed opponent ahead, with a 410 ms delay when changing target.
const n = Number(process.argv[2] || 64)
const passive = process.env.PASSIVE === '1'
const originalRandom = Math.random
for (const level of process.argv.length > 3
  ? process.argv.slice(3).map(Number)
  : [1]) {
  const durations: number[] = [],
    first: number[] = [],
    tags: number[] = [],
    won: number[] = [],
    timeouts: number[] = [],
    whenOut: number[] = []
  for (let i = 0; i < n; i++) {
    Math.random = random(832414 + i * 5753)
    const m = new Match(boxes, {
      duration: 120,
      velocity: 84,
      difficulty: level,
    })
    const c = { keys: new Set<string>(), aim: false, fire: false }
    let out = false,
      firstHit = 0
    m.onEvent = (e) => {
      if (e.kind === 'out' && !firstHit) firstHit = m.clock - 3
    }
    let react = 0,
      old = -1
    while (m.phase !== 'point') {
      const a = m.hero
      if (!a.out && !passive) {
        if (a.p[2] > 15.4) c.keys.add('KeyW')
        else c.keys.clear()
        const b = m.players
          .slice(5)
          .find(
            (p) =>
              !p.out &&
              p.p[2] < a.p[2] &&
              !trace(
                add(a.head, [0, -0.07, 0]),
                sub(p.head, a.head),
                boxes,
                0.025,
              ),
          )
        if (!b) {
          old = -1
          c.fire = false
        } else {
          if (old !== b.id) {
            old = b.id
            react = 0.41
          }
          react -= 0.01
          const d = sub(b.head, a.head)
          const yaw = Math.atan2(d[0], -d[2]) - a.yaw
          a.yaw += clamp(yaw, -0.035, 0.035)
          a.pitch = Math.asin(d[1] / len(d)) + 0.007
          c.fire = react <= 0
        }
      } else if (a.out && !out) {
        out = true
        whenOut.push(m.clock - 3)
      }
      m.step(0.01, c)
    }
    won.push(+(m.winner === 0))
    first.push(firstHit)
    durations.push(m.clock - 3)
    timeouts.push(+(m.remaining <= 0))
    tags.push(m.hero.tags)
  }
  const avg = (v: number[]) =>
    !v.length ? null : +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2)
  console.log({
    n,
    level,
    passive,
    win: avg(won),
    length: avg(durations),
    first: avg(first),
    tags: avg(tags),
    timeouts: avg(timeouts),
    out: avg(whenOut),
  })
}

Math.random = originalRandom
