import { el } from './menu'
import type { Match, Player, Event } from './match'
let until = 0,
  flash = 0
function text(id: string, s: string | number) {
  const node = el(id)
  if (node.textContent !== String(s)) node.textContent = String(s)
}
export function resetHUD() {
  until = flash = 0
  el('splash').replaceChildren()
}
export function feedback(e: Event, m: Match) {
  if (e.kind !== 'out') return
  if (e.player === m.hero) {
    text('notice', '✓  ' + e.target!.name + ' eliminated')
    until = m.clock + 1.45
  }
  if (e.target === m.hero) {
    flash = m.clock + 1.3
    if (e.p[1] > m.hero.head[1] - 0.15) {
      for (let i = 0; i < 32; i++) {
        const drop = document.createElement('i'),
          size = i === 0 ? 24 : Math.random() ** 2 * 7 + 0.4
        drop.style.cssText =
          'width:' +
          size +
          'vw;height:' +
          size * 0.9 +
          'vw;left:' +
          (i === 0 ? 12 : Math.random() * 74) +
          '%;top:' +
          (i === 0 ? 26 : Math.random() * 100) +
          '%'
        el('splash').append(drop)
      }
    }
  }
}
export function hud(m: Match, a: Player) {
  const t = Math.ceil(Math.max(m.remaining, 0))
  text('time', Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'))
  text('round', 'ROUND ' + m.round)
  text('sa', m.score[0])
  text('sb', m.score[1])
  for (const i of [0, 1]) {
    const box = el(i ? 'blue' : 'gold'),
      count = m.count(i)
    if (box.childElementCount !== count) box.innerHTML = '<i></i>'.repeat(count)
  }
  text('balls', a.ammo)
  text('reserve', '/ ' + a.reserve)
  text(
    'refill',
    a.reload
      ? 'Reloading'
      : a.ammo < 20
        ? a.reserve
          ? 'R · Reload'
          : 'No reserve'
        : '',
  )
  const energy = el<HTMLProgressElement>('energy')
  energy.value = a.energy
  energy.hidden = a.energy > 0.98
  el('notice').hidden = m.clock > until
  el('ammo').hidden = a.out
  el('reticle').hidden = a.out || m.phase !== 'live'
  if (m.clock > flash && el('splash').childElementCount)
    el('splash').replaceChildren()
  let title = '',
    sub = ''
  if (m.phase === 'point') {
    title =
      m.winner < 0 ? 'Draw' : m.winner ? 'Round lost' : 'Round won'
    sub = 'Round ' + m.round + ' complete'
  } else if (m.phase === 'ready') {
    title = String(Math.ceil(m.delay))
    sub = 'Yellow team · Eliminate the blue team'
  } else if (m.clock < flash) {
    title = 'You were hit'
    sub = 'Out for the round'
  }
  text(
    'watch',
    m.hero.out && !a.out
      ? 'Spectating · ' + a.name + '     [Tab] Switch'
      : '',
  )
  const msg = title ? '<small>' + sub + '</small>' + title : ''
  if (el('announce').innerHTML !== msg) el('announce').innerHTML = msg
}
export function results(m: Match) {
  const [a, b] = m.score
  el('results').querySelector('h2')!.textContent =
    a === b ? 'Draw' : a > b ? 'Victory' : 'Defeat'
  el('summary').innerHTML =
    '<label>Yellow × Blue<strong>' +
    a +
    ' × ' +
    b +
    '</strong></label><label>Your eliminations<strong>' +
    m.hero.tags +
    '</strong></label><label>Balls fired<strong>' +
    m.hero.shots +
    '</strong></label>'
}
