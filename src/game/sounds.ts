import type { AudioSpace } from '../engine/audio'
import type { V } from '../engine/math'
import type { Event } from './match'
// The part of an event that can be heard; recordings replay the same fields.
export type Heard = Pick<Event, 'kind' | 'p' | 'material'> & {
  player: { id: number; speed?: number; prone?: number }
  target?: { id: number }
}
// Leaves gather in patches, the rest is grass and soil.
const leafy = (p: V) =>
  0.5 +
  0.5 *
    Math.sin(p[0] * 0.61 + 1.7 * Math.sin(p[2] * 0.37)) *
    Math.cos(p[2] * 0.53)
// The whistle carries over the barricades.
const REFEREE: V = [0, 7, 0]
export function sound(audio: AudioSpace, e: Heard, ear = 0) {
  const mine = e.player.id === ear
  const at = mine && e.kind !== 'hit' ? undefined : e.p
  const r = 0.95 + Math.random() * 0.1
  // No two markers sound the same.
  const tune = r * (1 + (((e.player.id * 7) % 10) - 4.5) * 0.016)
  const { speed = 3, prone = 0 } = e.player
  switch (e.kind) {
    case 'start':
      audio.play('whistle', { at: REFEREE, gain: 0.8, reach: 14, echo: 1 })
      break
    case 'fire':
      if (mine) {
        audio.play('fire', { gain: 0.62, rate: r * 0.97, echo: 0.6 })
        audio.thump(150, 52, 0.075, { gain: 0.34, echo: 0.2 })
        audio.play('hiss', { gain: 0.1, delay: 0.018, echo: 0.1 })
        // The bolt returns and the loader drops the next ball.
        audio.play('click', {
          gain: 0.11,
          delay: 0.052,
          rate: r * 1.2,
          echo: 0,
        })
        break
      }
      audio.play('fire', {
        at,
        gain: 0.85,
        rate: tune,
        reach: 4.5,
        echo: 0.6,
      })
      audio.play('far', { at, gain: 0.4, rate: tune, reach: 9, echo: 0.6 })
      break
    case 'pass':
      // A ball cuts the air next to the mask.
      audio.thump(
        2600 * r,
        620,
        0.13,
        { at, gain: 0.55, reach: 1.2, echo: 0.1 },
        true,
      )
      break
    case 'step': {
      const crawl = prone > 0.4
      const force = crawl ? 0.35 : Math.min(1.25, 0.28 + speed * 0.17),
        leaves = leafy(e.p),
        base = { at, rate: r * (0.94 + speed * 0.018), reach: 1.8, echo: 0.22 }
      const own = mine ? 0.5 : 1.15
      audio.play('leaves', {
        ...base,
        gain: own * force * (0.25 + 0.75 * leaves),
      })
      audio.play('grass', { ...base, gain: own * force * (1 - 0.7 * leaves) })
      if (crawl) audio.play('cloth', { ...base, gain: own * 0.5 })
      else
        audio.thump(94 * r, 46, 0.085, {
          at,
          gain: own * force * 0.2,
          reach: 1.8,
          echo: 0,
        })
      if (Math.random() < 0.055 * force)
        audio.play('twig', { ...base, gain: own * 0.62 * force })
      if (speed > 4.6)
        audio.play('cloth', { ...base, gain: own * 0.22, rate: r * 1.15 })
      break
    }
    case 'dive':
      audio.play('cloth', { at, gain: 0.75, rate: 1.1 * r, reach: 2 })
      if (mine) audio.play('leaves', { gain: 0.35, rate: 1.1 })
      break
    case 'land':
      audio.play('land', { at, gain: 0.72, rate: r, reach: 2.4, echo: 0.3 })
      audio.play('leaves', { at, gain: 0.8, rate: r, reach: 2.2 })
      audio.play('leaves', {
        at,
        gain: 0.5,
        rate: r * 0.88,
        delay: 0.17,
        reach: 2.2,
      })
      audio.play('rattle', { at, gain: 0.24, rate: 1.1, delay: 0.03 })
      break
    case 'rise':
      audio.play('cloth', { at, gain: 0.6, rate: 0.92 * r })
      audio.play('grass', { at, gain: 0.4, delay: 0.2 })
      break
    case 'hit': {
      const m = e.material,
        cue = { at, reach: 3, rate: r }
      if (m === 14) {
        audio.play('land', { ...cue, gain: 0.5, rate: 1.5 * r, echo: 0.2 })
        audio.play('cloth', { ...cue, gain: 0.4, rate: 1.3 })
      } else if (m === 15) audio.play('metal', { ...cue, gain: 0.62 })
      else if (m === 1) {
        audio.play('leaves', { ...cue, gain: 0.62, rate: 1.35 * r })
        audio.thump(120, 50, 0.07, { at, gain: 0.22, reach: 3 })
      } else if (m === 5) {
        // Concrete gives a short, hard tick.
        audio.play('wood', { ...cue, gain: 0.5, rate: 1.55 * r })
        audio.play('twig', { ...cue, gain: 0.35, rate: 0.8 })
      } else if (m === 16)
        audio.play('land', { ...cue, gain: 0.5, rate: 1.25 * r })
      else
        audio.play('wood', {
          ...cue,
          gain: 0.72,
          rate: (m === 3 ? 0.82 : 1) * r,
        })
      // The shell breaks and paint spatters.
      audio.play('splat', { ...cue, gain: 0.42, rate: 1.15 * r, echo: 0.2 })
      break
    }
    case 'reload':
      audio.play('cloth', { at, gain: 0.34, rate: r, reach: 1.6 })
      audio.play('latch', {
        at,
        gain: 0.42,
        delay: 0.32,
        rate: 1.1 * r,
        reach: 1.6,
      })
      audio.play('rattle', {
        at,
        gain: 0.6,
        delay: 0.66,
        rate: 1.16 * r,
        reach: 1.6,
      })
      audio.play('latch', {
        at,
        gain: 0.55,
        delay: 1.5,
        rate: 0.95 * r,
        reach: 1.6,
      })
      break
    case 'out':
      if (e.target?.id === ear) {
        // On the listener's own mask: a dull crack and a ring.
        audio.play('wood', { gain: 0.8, rate: 1.25, low: 3400, echo: 0.1 })
        audio.play('splat', { gain: 0.75, rate: 0.85, low: 5000, echo: 0 })
        audio.thump(110, 40, 0.2, { gain: 0.55, echo: 0 })
        audio.thump(3150, 3100, 1.3, { gain: 0.022, delay: 0.03, echo: 0 })
      } else if (mine)
        audio.play('click', { gain: 0.5, rate: 1.5, delay: 0.03, echo: 0 })
      break
    case 'point':
      audio.play('whistle', { at: REFEREE, gain: 0.8, reach: 14, echo: 1 })
      audio.play('whistle', {
        at: REFEREE,
        gain: 0.8,
        reach: 14,
        echo: 1,
        delay: 0.62,
      })
      break
  }
}
