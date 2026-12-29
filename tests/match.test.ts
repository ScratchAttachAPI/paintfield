import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Match, type Controls } from '../src/game/match'
import { woodland } from '../src/game/arena'
import { move, trace, trajectory, type Box } from '../src/engine/physics'
import { type V, random } from '../src/engine/math'
import { Visuals } from '../src/game/models'
const settings = { velocity: 84, duration: 120, difficulty: 1 }
const controls = (): Controls => ({ fire: false, aim: false, keys: new Set() })
const wall: Box = { p: [0, 1, -2], half: [2, 1, 0.05], material: 2 }
test('swept contact selects the first thin surface and its outward normal', () => {
  const far: Box = { ...wall, p: [0, 1, -5] }
  const hit = trace([0, 1, 0], [0, 0, -9], [far, wall])
  assert.equal(hit?.box, wall)
  assert.deepEqual(hit?.n, [0, 0, 1])
  assert.ok(Math.abs(hit!.t - 1.95 / 9) < 1e-6)
  assert.equal(trace([0, 1, 0], [0, 0, 9], [wall]), undefined)
})
test('gravity and drag curve a moving ball', () => {
  const r = trajectory([0, 0, -84], 0.01, 0.016, 9.81)
  assert.ok(r.delta[1] < 0 && r.delta[2] < 0 && r.velocity[2] > -84)
})
test('a standing player slides along the front of cover', () => {
  const p: V = [0, 0, -1.63]
  move(p, [2, -1, -5], 0.01, [wall])
  assert.ok(p[2] >= -1.641 && p[0] > 0.01 && p[1] === 0)
})
test('a shot strikes cover before an opponent, creates a persistent stain and expires as spray', () => {
  const m = new Match([wall], settings),
    fx = new Visuals(),
    c = controls()
  const a = m.players[5]
  m.hero.p = [0, 0, 0]
  a.p = [0, 0, -4]
  m.phase = 'live'
  m.onEvent = (e) => {
    if (e.kind === 'hit') fx.hit(e, m.clock)
  }
  c.fire = true
  m.step(0.01, c)
  c.fire = false
  assert.equal(m.balls.length, 1)
  for (let i = 0; i < 5; i++) m.step(0.01, c)
  assert.equal(m.balls.length, 0)
  assert.equal(a.out, false)
  assert.equal(fx.decals.items.length, 1)
  assert.equal(fx.spray.items.length, 34)
  m.clock += 0.5
  fx.frame(
    m,
    m.hero,
    { eye: m.hero.head, yaw: 0, pitch: 0, fov: 64 },
    [0, 0, 0],
  )
  assert.equal(fx.spray.items.length, 0)
  assert.equal(fx.decals.items.length, 1)
})
test('one hit eliminates; round transition restores players and keeps the score', () => {
  const m = new Match([], settings),
    c = controls()
  m.hero.p = [0, 0, 0]
  m.players[5].p = [0, 0, -4]
  m.players.slice(6).forEach((a) => (a.out = true))
  m.phase = 'live'
  c.fire = true
  for (let i = 0; i < 10; i++) m.step(0.01, c)
  assert.equal(m.players[5].out, true)
  assert.equal(m.hero.tags, 1)
  assert.deepEqual(m.score, [1, 0])
  c.fire = false
  for (let i = 0; i < 330; i++) m.step(0.01, c)
  assert.equal(m.count(1), 5)
  assert.equal(m.round, 2)
  assert.equal(m.hero.tags, 1)
  assert.equal(m.hero.ammo, 100)
  m.phase = 'live'
  m.players.slice(5).forEach((a) => (a.out = true))
  for (let i = 0; i < 340; i++) m.step(0.01, c)
  assert.equal(m.phase, 'over')
  assert.deepEqual(m.score, [2, 0])
})
test('all ten spawn points are clear and routes cross the arena', () => {
  const m = new Match(woodland().boxes, settings)
  for (const a of m.players) {
    assert.ok(!trace(a.head, [0, -1, 0], m.boxes, 0.31))
    assert.ok(m.nav.path(a.p, [0, 0, -a.p[2]]).length > 0)
  }
})
test('timeout favors players left on the field; a tie awards no point', () => {
  for (const tie of [true, false]) {
    const m = new Match([], settings)
    m.phase = 'live'
    m.remaining = 0.001
    m.players[2].out = !tie
    m.step(0.01, controls())
    assert.deepEqual(m.score, tie ? [0, 0] : [0, 1])
  }
})
test('a teammate intercepts a ball without an elimination', () => {
  const m = new Match([], settings)
  m.phase = 'live'
  m.hero.p = [0, 0, 0]
  m.players[1].p = [0, 0, -2]
  m.players[5].p = [0, 0, -4]
  const c = controls()
  c.fire = true
  m.step(0.01, c)
  c.fire = false
  for (let i = 0; i < 8; i++) m.step(0.01, c)
  assert.equal(m.balls.length, 0)
  assert.equal(m.count(0), 5)
  assert.equal(m.count(1), 5)
  assert.equal(m.hero.tags, 0)
})
test('a reload transfers only the missing rounds from the reserve', () => {
  const m = new Match([], settings)
  m.phase = 'live'
  m.hero.ammo = 71
  const c = controls()
  c.keys.add('KeyR')
  m.step(0.01, c)
  c.keys.clear()
  assert.ok(m.hero.reload > 0)
  for (let i = 0; i < 180; i++) m.step(0.01, c)
  assert.equal(m.hero.ammo, 100)
  assert.equal(m.hero.reserve, 271)
})

test('a dive carries the player low, blocks steering and ends lying down', () => {
  const m = new Match([], settings),
    c = controls(),
    seen: string[] = []
  m.phase = 'live'
  m.hero.p = [0, 0, 0]
  m.players.slice(1).forEach((a, i) => (a.p = [30 + i, 0, 30]))
  m.onEvent = (e) => e.player === m.hero && seen.push(e.kind)
  c.keys.add('KeyW').add('KeyX')
  for (let i = 0; i < 130; i++) m.step(0.01, c)
  assert.ok(m.hero.p[2] < -2 && m.hero.p[2] > -4.5)
  assert.equal(m.hero.down, true)
  assert.ok(m.hero.prone > 0.95 && m.hero.eye < 0.45 && m.hero.p[1] === 0)
  assert.ok(seen.includes('dive') && seen.includes('land'))
  const z = m.hero.p[2]
  for (let i = 0; i < 100; i++) m.step(0.01, c)
  assert.ok(z - m.hero.p[2] < 1.1, 'crawls slowly')
  c.keys.clear()
  c.keys.add('KeyX')
  for (let i = 0; i < 120; i++) m.step(0.01, c)
  assert.ok(!m.hero.down && m.hero.eye > 1.5 && m.hero.prone < 0.05)
})
test('a prone player ducks under a high shot but can be tagged along the body', () => {
  for (const [height, out] of [
    [1.2, false],
    [0.18, true],
  ] as const) {
    const m = new Match([], settings),
      a = m.players[5]
    m.phase = 'live'
    a.p = [0, 0, 0]
    Object.assign(a, { down: true, prone: 1, eye: 0.4, yaw: 0, bodyYaw: 0 })
    a.brain.prone = 9
    m.balls.push({ p: [-2, height, 1.02], v: [84, 0, 0], owner: m.hero })
    for (let i = 0; i < 5; i++) m.step(0.01, controls())
    assert.equal(a.out, out)
  }
})
test('a dive towards cover never leaves the head or the legs inside a wall', () => {
  const { boxes } = woodland()
  for (let k = 0; k < 40; k++) {
    const m = new Match(boxes, settings),
      c = controls(),
      a = m.hero
    m.phase = 'live'
    a.yaw = k * 0.63
    c.keys.add('KeyW').add('KeyX')
    for (let i = 0; i < 160; i++) m.step(0.01, c)
    if (a.out) continue
    for (const b of boxes.slice(1)) {
      if (b.p[1] - b.half[1] > 0.4) continue
      assert.ok(
        Math.abs(a.p[0] - b.p[0]) > b.half[0] + 0.2 ||
          Math.abs(a.p[2] - b.p[2]) > b.half[2] + 0.2,
      )
    }
  }
})

test('a near miss frightens a bot, tells it where the shot came from and reaches the player as a sound', () => {
  const m = new Match([], settings),
    heard: string[] = []
  m.phase = 'live'
  m.players.forEach((a, i) => (a.p = [40 + i * 3, 0, 40]))
  const a = m.players[5]
  a.p = [0, 0, 0]
  m.hero.p = [0, 0, 10]
  m.onEvent = (e) => heard.push(e.kind)
  const ball = (from: V, v: V, owner = m.hero) => m.balls.push({ p: from, v, owner })
  ball([0.8, 1.6, 4], [0, 0, -84])
  for (let i = 0; i < 8; i++) m.step(0.01, controls())
  assert.equal(a.out, false)
  assert.ok(a.brain.fear > 0.2 && a.brain.noise)
  ball([0.8, 1.6, 6], [0, 0, 84], a)
  for (let i = 0; i < 8; i++) m.step(0.01, controls())
  assert.equal(m.hero.out, false)
  assert.equal(heard.filter((k) => k === 'pass').length, 1)
})
test('running is heard from afar, crouching is not', () => {
  for (const low of [false, true]) {
    const m = new Match([], { ...settings, difficulty: 2 }),
      c = controls()
    m.phase = 'live'
    m.players.forEach((a, i) => (a.p = [60 + i * 3, 0, 60]))
    m.hero.p = [0, 0, 9]
    const a = m.players[5]
    // Behind the listener's back.
    a.p = [0, 0, 0]
    a.yaw = 0
    c.keys.add('KeyD').add(low ? 'KeyC' : 'KeyS')
    if (low) for (let i = 0; i < 80; i++) m.hero.stance(1.04, 13, 0.01)
    else m.hero.p = [0, 0, 5]
    let noticed = false
    for (let i = 0; i < 90; i++) {
      a.p = [0, 0, 0]
      a.yaw = 0
      m.step(0.01, c)
      noticed ||= a.brain.noiseTime > 0
    }
    assert.equal(noticed, !low)
  }
})
test('every difficulty plays full matches, and higher levels are harder', () => {
  const { boxes } = woodland(),
    native = Math.random
  const score: number[] = []
  try {
    for (const difficulty of [0, 1, 2, 3]) {
      Math.random = random(77)
      let left = 0
      for (let k = 0; k < 10; k++) {
        const m = new Match(boxes, { ...settings, difficulty })
        while (m.phase !== 'point') m.step(0.02, controls())
        assert.ok(m.players.every((a) => a.p.every(Number.isFinite)))
        left += m.count(1) - m.count(0)
      }
      score.push(left)
    }
  } finally {
    Math.random = native
  }
  assert.ok(score[3] > score[0] + 10, score.join())
})
