import type { AudioSpace } from '../engine/audio'
import type { Event } from './match'
export function sound(audio: AudioSpace, e: Event) {
  const at = e.player.id === 0 && e.kind !== 'hit' ? undefined : e.p
  const tone = audio.pulse.bind(audio),
    r = 0.91 + Math.random() * 0.18
  switch (e.kind) {
    case 'fire':
      tone(354 * r, 74, 0.095, 0.45, at)
      tone(2250 * r, 310, 0.118, 0.65, at, true)
      tone(4300, 1100, 0.048, 0.19, at, true, 0.029)
      break
    case 'step':
      tone(117 * r, 43, 0.15, 0.103, at)
      tone(1300 * r, 175, 0.185, 0.132, at, true)
      tone(2850, 680, 0.13, 0.057, at, true, 0.051)
      break
    case 'dive':
      tone(420 * r, 160, 0.2, 0.16, at, true)
      break
    case 'land':
      tone(92 * r, 34, 0.24, 0.42, at)
      tone(760 * r, 130, 0.3, 0.34, at, true)
      for (let i = 0; i < 6; i++)
        tone(1500 * r, 420, 0.16, 0.09, at, true, 0.05 + i * 0.055)
      break
    case 'rise':
      tone(620 * r, 1150, 0.22, 0.09, at, true)
      tone(980 * r, 300, 0.16, 0.08, at, true, 0.16)
      break
    case 'hit': {
      const h =
        e.material === 1
          ? 124
          : e.material === 5
            ? 780
            : e.material === 14
              ? 183
              : 372
      tone(h * r, h * 0.48, 0.079, 0.23, at)
      tone(1370 * r, 240, 0.175, 0.42, at, true)
      for (let i = 0; i < 5; i++)
        tone(900 + 1000 * Math.random(), 420, 0.04, 0.084, at, true, 0.009 * i)
      break
    }
    case 'reload':
      for (let i = 0; i < 15; i++)
        tone(
          900 + Math.random() * 1300,
          320,
          0.12,
          0.134,
          at,
          true,
          0.77 + i * 0.028,
        )
      tone(680, 245, 0.094, 0.24, at, false, 1.53)
      break
    case 'out':
      if (e.player.id === 0) tone(1340, 970, 0.14, 0.11)
      break
    case 'point':
      tone(1810, 1750, 0.32, 0.08)
      break
  }
}
