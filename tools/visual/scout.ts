// Finds seeds whose round makes good footage. Usage: npx tsx scout.ts <from> <to>
import { woodland } from '../../src/game/arena'
import { Match } from '../../src/game/match'
import { Pilot, seeded } from './pilot'
const { boxes } = woodland()
const [from, to] = process.argv.slice(2).map(Number)
const native = Math.random
for (let seed = from; seed < to; seed++) {
  Math.random = seeded(seed)
  const m = new Match(boxes, { duration: 120, difficulty: 1, velocity: 84 })
  const input = { keys: new Set<string>(), fire: false, aim: false }
  const log: string[] = [], marks: number[] = []
  m.onEvent = (e) => {
    if (e.kind === 'out' && (e.player === m.hero || e.target === m.hero)) { log.push((e.player === m.hero ? 'tag' : 'HIT') + m.clock.toFixed(1)); marks.push(m.clock) }
    if (e.player === m.hero && (e.kind === 'dive' || e.kind === 'reload')) { log.push(e.kind + m.clock.toFixed(1)); marks.push(m.clock) }
  }
  Math.random = seeded(seed); m.reset()
  const pilot = new Pilot()
  while (m.phase !== 'point' && m.clock < 60) { pilot.drive(m, input, 0.01); m.step(0.01, input) }
  Math.random = native
  marks.push(m.clock)
  const gap = Math.max(...marks.map((t, i) => t - (marks[i - 1] ?? 3)))
  const h = m.hero, dives = log.filter((l) => l[0] === 'd').length
  const score = h.tags * 3 + Math.min(h.shots, 60) * 0.08 + dives * 2 + (log.some((l) => l[0] === 'r') ? 4 : 0) - (h.out ? 6 : 0) - (m.winner ? 6 : 0) - gap * 0.35 - Math.max(0, m.clock - 38) * 0.4
  console.log(score.toFixed(1), seed, m.clock.toFixed(1) + 's', h.shots, log.join(' '))
}
