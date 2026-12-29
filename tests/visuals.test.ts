import { test } from 'node:test'
import assert from 'node:assert/strict'
import { projectSky } from '../src/engine/irradiance'
import { Match } from '../src/game/match'
import { Visuals, camera } from '../src/game/models'
import { woodland } from '../src/game/arena'
import { decide, skills } from '../src/game/tactics'
import { type V } from '../src/engine/math'
import motion from '../src/game/motion.json'

const settings = { duration: 120, velocity: 84, difficulty: 1 }
test('a uniform panorama produces constant irradiance independent of the normal', () => {
  const raw = new Uint8ClampedArray(128 * 64 * 4).fill(255)
  const sh = projectSky(raw, 128, 64)
  assert.ok(Math.abs(sh[0] - 1) < 0.001)
  assert.ok(sh.slice(4).every((n) => Math.abs(n) < 0.001))
  raw.fill(0, raw.length / 2)
  const sky = projectSky(raw, 128, 64)
  assert.ok(sky[8] > 0.49 && sky[8] < 0.51)
})
test('ducking lowers the pelvis without dragging the supporting feet', () => {
  const m = new Match([], settings),
    v = new Visuals()
  const a = m.players[1]
  const frame = () =>
    v.frame(m, m.hero, camera(m.hero, 1, 68), [0, 0, 0])[2].bones
  function position(bones: number[], i: number) {
    const [x, y, z] = motion.pivot[i],
      k = i * 16
    return [0, 1, 2].map(
      (j) =>
        bones[k + j] * x +
        bones[k + 4 + j] * y +
        bones[k + 8 + j] * z +
        bones[k + 12 + j],
    )
  }
  const standing = frame()
  a.eye = 1.08
  const low = frame()
  // Nine visible athletes and the shadow of the player's own body.
  assert.equal(low.length, 10 * 24 * 16)
  assert.ok(low.every(Number.isFinite))
  assert.ok(position(standing, 0)[1] - position(low, 0)[1] > 0.36)
  for (const foot of [3, 7])
    assert.deepEqual(position(standing, foot), position(low, foot))
})
test('an opponent cannot acquire a hidden target and reacts before firing on a visible one', () => {
  const m = new Match([], settings),
    a = m.players[5]
  a.p = [0, 0, -6]
  m.hero.p = [0, 0, 0]
  const blocked = [{ p: [0, 1, -3] as V, half: [1, 1, 0.1] as V, material: 2 }]
  const perceive = (cover: boolean) =>
    decide(a, 0.01, {
      players: [m.hero, a],
      nav: m.nav,
      boxes: cover ? blocked : [],
      squad: m.squads[1],
      skill: skills[1],
      clock: m.clock,
      remaining: 120,
      velocity: 84,
      fire: () => assert.fail('unexpected immediate shot'),
      dive: () => {},
      reload: () => {},
    })
  a.think = 0
  perceive(true)
  assert.equal(a.target, undefined)
  a.think = 0
  perceive(false)
  assert.equal(a.target, m.hero)
  assert.ok(a.reaction > 0.36)
})
test('every part of a tree shares its wind anchor and its detail distance', () => {
  const trees = woodland().world.items.filter((o) => o.lod)
  assert.ok(trees.length > 100)
  // Limbs, needles and, on tall trees, the trunk: every part of one tree must
  // share its anchor and switch detail at the same distance.
  const groups = new Map<string, typeof trees>()
  for (const t of trees) groups.set(t.p.join(), [...(groups.get(t.p.join()) ?? []), t])
  for (const parts of groups.values()) {
    assert.ok(parts.length === 2 || parts.length === 3)
    for (const t of parts) {
      assert.equal(t.lod!.distance, parts[0].lod!.distance)
      assert.notEqual(t.shape, t.lod!.shape)
      assert.deepEqual(t.data.slice(0, 3), parts[0].data.slice(0, 3))
    }
  }
})

test('a prone athlete lies along the ground with the head in front of the feet', () => {
  const m = new Match([], settings),
    a = m.players[1]
  a.p = [0, 0, 0]
  a.yaw = a.bodyYaw = 0
  for (const dive of [0, 0.7])
    for (const prone of [0.2, 0.6, 1]) {
      Object.assign(a, { prone, dive, eye: 1.6 - 1.2 * prone, down: true })
      const { bones } = new Visuals().frame(
        m,
        m.hero,
        camera(m.hero, 1, 68),
        [0, 0, 0],
      )[2]
      assert.ok(bones.every(Number.isFinite))
      const at = (i: number) => {
        const [x, y, z] = motion.pivot[i],
          k = i * 16
        return [0, 1, 2].map(
          (j) =>
            bones[k + j] * x +
            bones[k + 4 + j] * y +
            bones[k + 8 + j] * z +
            bones[k + 12 + j],
        )
      }
      for (let i = 0; i < 24; i++) assert.ok(at(i)[1] > -0.03, 'bone ' + i)
      if (prone === 1) {
        assert.ok(at(0)[1] < 0.3 && at(16)[1] < 0.35)
        assert.ok(at(3)[2] - at(16)[2] > 1.1)
      }
    }
})
