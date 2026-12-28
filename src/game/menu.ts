import { random } from '../engine/math'
export const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T
export function decorate() {
  const rnd = random(701)
  const c = document.createElement('canvas')
  c.width = 920
  c.height = 440
  const g = c.getContext('2d')!
  g.fillRect(0, 0, 920, 440)
  g.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 22000; i++) {
    const r = 0.5 + Math.pow(rnd(), 8) * 4
    g.globalAlpha = rnd() * 0.96
    g.fillRect(rnd() * 920, rnd() * 440, r, r * (0.35 + rnd() * 0.65))
  }
  for (let j = 0; j < 145; j++) {
    g.save()
    g.translate(rnd() * 920, rnd() * 440)
    g.rotate(rnd() * Math.PI)
    for (let i = 0; i < 70; i++) {
      g.globalAlpha = rnd()
      g.fillRect(
        (rnd() - 0.5) * rnd() * 56,
        (rnd() - 0.5) * rnd() * 14,
        rnd() * 4,
        rnd() * 1.95,
      )
    }
    g.restore()
  }
  el('home').style.setProperty('--worn', 'url(' + c.toDataURL() + ')')
  for (let i = 0; i < 96; i++) {
    const p = document.createElement('i'),
      r = 0.8 + rnd() ** 3 * 2.5
    p.style.cssText =
      'left:' +
      rnd() * 97 +
      '%;top:' +
      rnd() * 100 +
      '%;width:' +
      r +
      'px;height:' +
      r +
      'px;animation-duration:' +
      (6 + rnd() * 13) +
      's;animation-delay:-' +
      rnd() * 20 +
      's'
    el('dust').append(p)
  }
}
