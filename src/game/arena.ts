import { Scene, Shape as S, relief } from '../engine/geometry'
import {
  random,
  turn,
  identity,
  add,
  scale,
  basis,
  unit,
  sub,
  cross,
  len,
  type V,
} from '../engine/math'
import type { Box } from '../engine/physics'
export const paint = [0xffc610, 0x10c0ef]
export const bands = [0xfebd15, 0x079fd8]
export function stain(
  scene: Scene,
  p: V,
  n: V,
  size: number,
  c: number,
  seed: number,
) {
  // The visible ground rolls gently around the flat collision plane.
  if (n[1] > 0.9 && p[1] < 0.05) {
    const [x, , z] = p,
      e = 0.08
    p = [x, relief(x, z) + 0.004, z]
    n = unit([
      relief(x - e, z) - relief(x + e, z),
      2 * e,
      relief(x, z - e) - relief(x, z + e),
    ])
  }
  const b = basis(scale(n, -1), Math.abs(n[1]) > 0.9 ? [0, 0, -1] : [0, 1, 0])
  return scene.put(
    S.Card,
    add(p, scale(n, 0.004 + (seed % 1) * 0.002)),
    [size, size, 1],
    c,
    12,
    b,
    0.25,
    seed,
    false,
  )
}
export function woodland() {
  const world = new Scene(),
    boxes: Box[] = [],
    rnd = random(249)
  const variation = random(23394)
  // Dressing has its own sequence so that the layout above never shifts.
  const dress = random(8817)
  const put = world.put.bind(world),
    beam = world.beam.bind(world)
  // Tree crowns, for the birds.
  const perches: V[] = []
  function solid(p: V, size: V, material: number) {
    boxes.push({ p, half: scale(size, 0.5), material })
  }
  const box = (p: V, s: V, m = 2, c = 0xffffff) =>
    put(S.Box, p, s, c, m, identity, 0.78, rnd())
  put(
    S.Terrain,
    [0, 0, 0],
    [1, 1, 1],
    0xf4f2ee,
    1,
    identity,
    0.88,
    0,
    false,
  ).r = 90
  // Lumber has its own sequence too.
  const wood = random(7741)
  const greys = [0xffffff, 0xeae4da, 0xd6cfc4, 0xf6ecdd, 0xc2bcb2, 0xffeeda]
  // One board: x runs along the grain, y across it, n is the way it faces.
  function plank(
    p: V,
    x: V,
    y: V,
    n: V,
    size: V,
    c = greys[Math.floor(wood() * greys.length)],
    mat = 2,
    shape = size[0] / size[1] > 3.2 && mat === 2
      ? S.Board + Math.floor(wood() * 3)
      : S.Post + Math.floor(wood() * 2),
  ) {
    // Turned end for end at random, so equal shapes do not line up.
    const f = wood() < 0.5 ? -1 : 1
    const o = put(
      shape,
      p,
      size,
      c,
      mat,
      [scale(x, f), scale(y, f), n],
      0.85,
      wood(),
    )
    o.thin = { shape: (shape + 5) as S, distance: 5 }
    return o
  }
  // Courses of boards nailed over a frame; the face stays inside the collision.
  function skin(
    at: (u: number, y: number) => V,
    along: V,
    n: V,
    w: number,
    y0: number,
    y1: number,
    studs: number[],
  ) {
    let y = y0
    while (y < y1 - 0.02) {
      let ht = 0.135 + wood() * 0.075
      if (y1 - y - ht < 0.09) ht = y1 - y
      const joints = studs.filter(
        (u, i) =>
          Math.abs(u) < w / 2 - 0.5 && (i + Math.round(y * 9)) % 2 === 0,
      )
      const ends = [-w / 2 - wood() * 0.02, ...joints, w / 2 + wood() * 0.02]
      for (let i = 0; i + 1 < ends.length; i++) {
        const a = ends[i] + 0.002,
          b = ends[i + 1] - 0.002,
          tilt = ((wood() - 0.5) * 0.007) / Math.max(1, b - a)
        const x = unit(add(along, [0, tilt, 0])),
          up = unit(add([0, 1, 0], scale(along, -tilt)))
        const p = at((a + b) / 2, y + ht / 2)
        plank(add(p, scale(n, -0.019 - wood() * 0.004)), x, up, n, [
          b - a,
          ht - 0.003 - wood() * 0.005,
          0.03,
        ])
        for (const u of studs)
          for (const d of [-0.3, 0.3]) {
            if (u < a - 0.03 || u > b + 0.03 || wood() < 0.08) continue
            const q = add(
              at(
                Math.min(
                  b - 0.025,
                  Math.max(a + 0.025, u + (wood() - 0.5) * 0.02),
                ),
                y + ht * (0.5 + d),
              ),
              scale(n, -0.002),
            )
            const nail = beam(
              q,
              add(q, scale(n, 0.003)),
              0.0095,
              0x6b5d47,
              33,
              0.0095,
              0.6,
            )
            nail.shadow = false
            nail.range = 9
          }
      }
      y += ht
    }
  }
  solid([0, -0.12, 0], [110, 0.24, 110], 1)
  function wall(
    x: number,
    z: number,
    w: number,
    h: number,
    side = false,
    sign = 0,
    concrete = false,
  ) {
    const loc = (u: number, y: number, d: number): V =>
      side ? [x + d, y, z + u] : [x + u, y, z + d]
    const sz = (w: number, h: number, d: number): V =>
      side ? [d, h, w] : [w, h, d]
    const mat = concrete ? 5 : 2,
      depth = concrete ? 0.52 : 0.18
    solid(loc(0, h / 2, 0), sz(w, h, depth), mat)
    const along: V = side ? [0, 0, 1] : [1, 0, 0]
    const outer: V = side ? [1, 0, 0] : [0, 0, 1]
    const studs = [
      -w * 0.5 + 0.18,
      ...(w > 3 ? [-w / 6, w / 6] : [0]),
      w * 0.5 - 0.18,
    ]
    if (concrete)
      put(
        S.Slab,
        loc(0, h / 2 - 0.04, 0),
        [w, h + 0.08, depth],
        0xf2efe8,
        5,
        [along, [0, 1, 0], outer],
        0.85,
        wood(),
      )
    else {
      box(loc(0, h * 0.5, 0), sz(w - 0.06, h - 0.03, 0.07), 2, 0x3d3832)
      plank(
        loc(0, h + 0.016, 0),
        along,
        outer,
        [0, 1, 0],
        [w + 0.06, depth + 0.07, 0.034],
      )
      for (const s of [-1, 1])
        skin(
          (u, y) => loc(u, y, (s * depth) / 2),
          along,
          scale(outer, s),
          w,
          0.012,
          h - 0.003,
          studs,
        )
    }
    for (const s of [-1, 1]) {
      if (!concrete) {
        plank(
          loc(s * (w * 0.5 - 0.18), h * 0.5 - 0.04, 0),
          [0, 1, 0],
          along,
          outer,
          [h + 0.2, 0.13, 0.27],
          0xdecdb7,
          6,
        )
      }
      const n: V = side ? [s, 0, 0] : [0, 0, s]
      if (!concrete) {
        for (const d of [-1, 1])
          for (let j = 0; j < 5; j++) {
            const q = loc(
              d * (w * 0.5 - 0.18),
              0.09 + j * (h - 0.16) * 0.25,
              s * 0.142,
            )
            beam(q, add(q, scale(n, 0.006)), 0.024, 0x6b5d47, 33, 0.024, 0.49)
          }
        const half = w * 0.5 - 0.26
        const a = loc(-half, 0.125, s * 0.125),
          b = loc(-half + Math.min(1.22, w * 0.27), h - 0.114, s * 0.125)
        const x = unit(sub(b, a))
        plank(
          scale(add(a, b), 0.5),
          x,
          cross(n, x),
          n,
          [len(sub(b, a)), 0.105, 0.05],
          0xe4d6c0,
          6,
        )
      }
      if (sign) {
        const b = basis(scale(n, -1))
        put(
          S.Card,
          loc(0, h * 0.54, s * (depth / 2 + 0.013)),
          [h * 0.68, h * 0.68, 1],
          0xffffff,
          10,
          b,
          0.8,
          Math.floor(variation() * 8),
          false,
        )
        box(
          loc(w * 0.5 - 0.46, h / 2, 0),
          sz(0.09, h - 0.01, depth + 0.012),
          0,
          0x97793e,
        )
      }
      for (let i = 0; i < w * 3.5; i++) {
        const u = (rnd() - 0.5) * (w - 0.68),
          y = 0.22 + rnd() * (h - 0.44)
        stain(
          world,
          loc(u, y, s * (depth * 0.5)),
          n,
          0.065 + rnd() ** 3 * 0.45,
          [0xce9d36, 0x31768a, 0x899247, 0xb47e46][Math.floor(rnd() * 4)],
          rnd() * 50,
        )
      }
    }
  }
  function spool(x: number, z: number) {
    solid([x, 0.64, z], [1.52, 1.28, 1.52], 2)
    for (const y of [0.07, 1.22]) {
      const a = wood() * 6.28
      put(
        S.Flange,
        [x, y, z],
        [1.8, 0.1, 1.8],
        0xf4ecdf,
        2,
        turn(a),
        0.8,
        wood(),
      )
      put(
        S.Flange,
        [x, y < 1 ? y + 0.062 : y - 0.062, z],
        [1.66, 0.05, 1.66],
        0xc9bfb2,
        2,
        turn(a + 1.57),
        0.8,
        wood(),
      )
    }
    put(S.Cylinder, [x, 0.64, z], [1.1, 1.0, 1.1], 0x4a433a, 6)
    for (let i = 0; i < 18; i++) {
      const a = i * 0.34907,
        n: V = [Math.sin(a), 0, Math.cos(a)]
      plank(
        [x + n[0] * 0.585, 0.645, z + n[2] * 0.585],
        [0, 1, 0],
        [n[2], 0, -n[0]],
        n,
        [1.02, 0.2, 0.045],
      )
    }
    for (let i = 0; i < 10; i++) {
      const a = i * 0.628
      put(
        S.Cylinder,
        [x + Math.sin(a) * 0.73, 1.28, z + Math.cos(a) * 0.73],
        [0.032, 0.012, 0.032],
        0x6b5d47,
        33,
        identity,
        0.6,
        i,
      )
    }
  }
  function tree(x: number, z: number, playable: boolean) {
    perches.push([x, playable ? 9 : 6 + (Math.abs(x * 7 + z * 3) % 6), z])
    const h = 11 + rnd() * 13,
      w = 0.28 + rnd() * 0.52
    if (playable) solid([x, h / 2, z], [w, h, w], 3)
    const seed = rnd(),
      angle = variation() * 6.28
    // The two tall scans have trunks of 65 and 26 centimetres.
    const kind = playable
      ? w > 0.42
        ? S.TallLimb
        : S.TallBLimb
      : [S.TallLimb, S.TallBLimb, S.YoungLimb, S.YoungBLimb, S.YoungCLimb][
          seed < 0.2 ? 0 : seed < 0.45 ? 1 : 2 + (Math.floor(seed * 97) % 3)
        ]
    const tall = kind === S.TallLimb || kind === S.TallBLimb
    const wide = playable
      ? w / (kind === S.TallLimb ? 0.65 : 0.27)
      : 0.82 + variation() * 0.45
    const high = playable
      ? Math.max(0.85, Math.min(1.2, h / (kind === S.TallLimb ? 18 : 13)))
      : wide * (0.92 + variation() * 0.2)
    const model: V = [wide, high, wide],
      axes = turn(angle)
    const y = playable ? 0 : relief(x, z) - 0.06
    // The scanned trunks lean a little; keep their base on the collision.
    const off =
      playable && kind === S.TallLimb ? scale(axes[0], -0.06 * wide) : [0, 0, 0]
    const foot: V = [x + off[0], y, z + off[2]]
    const radius = tall ? 2.9 : 2.2,
      middle = kind === S.TallLimb ? 12 : kind === S.TallBLimb ? 9 : 4
    const parts = [
      put(kind, foot, model, 0xffffff, 45, axes, 0.89, seed),
      put(
        (kind + 2) as S,
        foot,
        model,
        seed < 0.5 ? 0xf2f4ea : 0xfff6dc,
        9,
        axes,
        0.86,
        seed,
      ),
    ]
    if (tall)
      parts.push(
        put(
          (kind + 4) as S,
          foot,
          model,
          0xffffff,
          kind === S.TallLimb ? 43 : 44,
          axes,
          0.9,
          seed,
        ),
      )
    for (const item of parts) {
      // The sun projects away from the active field on these two edges.
      item.shadow = x >= -21 && z <= 27
      item.center = [x, y + middle * high * 0.8, z]
      item.r = Math.hypot(middle * high * 1.05, radius * wide * 1.3)
      item.lod = { shape: item.shape + 1, distance: playable ? 24 : 20 }
      item.data[20] = radius * wide
      item.data[21] = middle * high
    }
    if (playable) {
      const wrap = w * 1.09
      put(S.Cylinder, [x, 1.29, z], [wrap, 0.072, wrap], 0xa0873c, 14)
      for (let j = 0; j < 3; j++) {
        const a = angle + j * 2.1 + variation() * 0.7,
          r = w * 0.5 + 0.62
        put(
          S.Roots,
          [x + Math.sin(a) * r, relief(x, z) - 0.035, z + Math.cos(a) * r],
          [0.8, 0.8, 0.8],
          0xffffff,
          48,
          turn(a + 1.57),
          0.9,
          j,
          true,
          40,
        )
      }
    }
  }
  function turf(
    x: number,
    z: number,
    wide: number,
    high: number,
    range: number,
  ) {
    const k = wide * (0.85 + dress() * 0.5)
    const o = put(
      S.Turf,
      [x, relief(x, z) - 0.01, z],
      [k, Math.min(2.2, high) * 0.8, k],
      [0xf2ecc8, 0xd9dcb0, 0xe6d8a8, 0xffffff][Math.floor(dress() * 4)],
      53,
      turn(dress() * 6.28),
      0.8,
      dress(),
      false,
      range,
    )
    o.thin = { shape: S.TurfFar, distance: 4 }
  }
  // What years of use leave behind: drums, tyres, stumps, a fallen trunk.
  // Solid pieces sit in the four corners and against the fence, off the lanes.
  function scenery() {
    const set = random(4417)
    const thing = (
      shape: S,
      p: V,
      k: number,
      mat: number,
      yaw: number,
      c = 0xffffff,
      roll = 0,
    ) =>
      put(
        shape,
        p,
        [k, k, k],
        c,
        mat,
        turn(yaw, 0, roll),
        0.85,
        set(),
        true,
        60,
      )
    const tyres = (x: number, z: number, n: number) => {
      for (let i = 0; i < n; i++)
        thing(
          S.Tyre,
          [
            x + (set() - 0.5) * 0.07,
            0.005 + i * 0.172,
            z + (set() - 0.5) * 0.07,
          ],
          1.12,
          49,
          set() * 6.28,
        )
      solid([x, n * 0.086, z], [0.62, n * 0.172, 0.62], 16)
    }
    const drum = (x: number, z: number, plastic: boolean, c = 0xffffff) => {
      thing(
        plastic ? S.Drum : S.Barrel,
        [x, 0, z],
        1,
        plastic ? 51 : 50,
        set() * 6.28,
        c,
      )
      solid([x, 0.45, z], [0.56, 0.9, 0.56], 15)
    }
    for (const s of [-1, 1]) {
      drum(s * 14.6, s * 20.45, false)
      drum(s * 13.9, s * 20.6, false, 0xc9b09a)
      drum(s * 14.65, s * 19.7, true, 0xd8d8d8)
      tyres(s * 14.6, s * 18.9, 4)
      tyres(-s * 14.65, s * 20.5, 5)
      tyres(-s * 13.95, s * 20.6, 3)
      thing(S.Stump, [-s * 14.35, 0, s * 19.4], 0.72, 46, set() * 6)
      solid([-s * 14.35, 0.14, s * 19.4], [0.6, 0.28, 0.6], 3)
      // The trunk lies along the fence, no higher than a shin.
      thing(S.Log, [s * 14.72, -0.02, -s * 3.4], 0.62, 47, 1.57 + s * 0.04)
      solid([s * 14.75, 0.16, -s * 3.4], [0.5, 0.32, 2.3], 3)
      thing(S.Stump, [s * 14.55, 0, -s * 13.2], 0.62, 46, set() * 6)
      solid([s * 14.55, 0.12, -s * 13.2], [0.5, 0.24, 0.5], 3)
    }
    // Soft growth along the fence line hides the straight foot of the boards.
    for (let i = 0; i < 230; i++) {
      const s = set() < 0.5 ? -1 : 1,
        long = set() < 0.6
      const x = long ? s * (15.05 - set() ** 2 * 1.0) : (set() - 0.5) * 29,
        z = long ? (set() - 0.5) * 41 : s * (20.95 - set() ** 2 * 1.0)
      const y = relief(x, z) - 0.012,
        kind = set(),
        yaw = set() * 6.28
      if (kind < 0.16) {
        const k = 0.42 + set() * 0.38
        put(
          S.Shrub + (i % 2),
          [x, y, z],
          [k, k, k],
          0xe9ecd2,
          54,
          turn(yaw),
          0.8,
          i,
          true,
          40,
        )
      } else if (kind < 0.62) {
        const k = 1.9 + set() * 1.7
        put(
          S.Nettle,
          [x, y, z],
          [k, k, k],
          0xf4f4dc,
          27,
          turn(yaw),
          0.8,
          i,
          true,
          26,
        )
      } else {
        const k = 1.8 + set() * 1.4
        put(
          S.Weed + (i % 2),
          [x, y, z],
          [k, k, k],
          0xf0ecd0,
          52,
          turn(yaw),
          0.8,
          i,
          true,
          20,
        )
      }
    }
  }
  for (const s of [-1, 1]) {
    // Timber boundary, braces and safety poles.
    const inX: V = [-s, 0, 0],
      inZ: V = [0, 0, -s]
    box([s * 15.27, 1.01, 0], [0.06, 2.0, 42.6], 2, 0x37322c)
    const posts = Array.from({ length: 15 }, (_, i) => (i - 7) * 3)
    skin((u, y) => [s * 15.155, y, u], [0, 0, 1], inX, 42.6, 0.01, 2.04, posts)
    for (const u of posts)
      if (u % 2)
        plank(
          [s * 15.16, 1.85, u],
          [0, 1, 0],
          [0, 0, 1],
          inX,
          [3.8, 0.2, 0.2],
          0xdccfbd,
          6,
        )
    solid([s * 15.25, 1.6, 0], [0.22, 3.2, 43], 2)
    box([0, 1.17, s * 21.22], [30.4, 2.3, 0.06], 2, 0x37322c)
    const rail = Array.from({ length: 11 }, (_, i) => (i - 5) * 2.93)
    skin((u, y) => [u, y, s * 21.1], [1, 0, 0], inZ, 30.4, 0.01, 2.36, rail)
    solid([0, 1.5, s * 21.2], [30.5, 3, 0.2], 2)
    for (let j = -3; j <= 3; j++)
      plank(
        [j * 4.4, 1.55, s * 21.06],
        [0, 1, 0],
        [1, 0, 0],
        inZ,
        [3.2, 0.17, 0.16],
        0xdccfbd,
        6,
      )
    for (const side of [-1, 1]) {
      wall(side * 4, s * 14, 4.8, side === s ? 2.05 : 1.28, false, 1)
      wall(side * 11.1, s * 11.5, 4.1, 1.47, false, 0, true)
      wall(side * 7.65, s * 8.7, 3.8, 1.9, true)
      wall(side * 11.2, s * 3.8, 4.2, 2.05, false, 1)
      spool(side * 12.5, s * 16.5)
      // A few trunks stay as landmarks; the lanes are open.
      if (side === s) tree(7 * side, 16.9 * s, true)
      else tree(13.4 * side, 8 * s, true)
    }
    wall(s * 2, s * 7.8, 4.3, 1.46, false, 0, true)
    wall(-s * 3.3, s * 6.5, 3.2, 1.95, false, 1)
    wall(s * 7.7, 0, 2.85, 1.25, true)
    spool(-s * 2, s * 10.8)
    spool(s * 6.2, s * 6.6)
    spool(s * 11.2, -s * 0.35)
    // Central field house, open windows and a raised canopy.
    wall(0, s * 1.65, 5.1, 1.19)
    for (const d of [-1, 1])
      skin(
        (u, y) => [u, y, s * 1.65 + d * 0.095],
        [1, 0, 0],
        [0, 0, d],
        5.16,
        2.36,
        2.98,
        [-2.43, 0, 2.43],
      )
    for (const x of [-2.43, 0, 2.43]) {
      const p: V = [x, 1.5, s * 1.65],
        size: V = [0.18, 3.08, 0.28]
      plank(
        p,
        [0, 1, 0],
        [1, 0, 0],
        [0, 0, 1],
        [size[1], size[0], size[2]],
        0xdccfbd,
        6,
      )
      solid(p, size, 6)
    }
    solid([0, 2.67, s * 1.65], [5.16, 0.63, 0.19], 2)
    box([0, 2.69, s * 1.77], [1.7, 0.36, 0.02], 0, 0xcea328)
    for (let j = 0; j < 3; j++)
      put(
        S.Box,
        [j * 0.195 - 0.19, 2.69, s * 1.79],
        [0.12, 0.24, 0.02],
        0x212324,
        0,
        turn(0, 0, -0.36),
      )
    // The forest starts beyond a mown strip and is spread evenly along it.
    for (let j = 0; j < 16; j++) {
      tree(s * (20.5 + rnd() * 12), (j + rnd()) * 3.9 - 31, false)
      if (j < 9) tree((j + rnd()) * 4.4 - 20, s * (26.5 + rnd() * 9), false)
    }
  }
  // Roof: boards over felt on joists.
  box([0, 3.088, 0], [5.6, 0.012, 3.98], 2, 0x2b2824)
  for (let i = 0; i < 21; i++) {
    const z = -2.04 + (i + 0.5) * 0.1943
    plank(
      [0, 3.112, z],
      [1, 0, 0],
      [0, 0, 1],
      [0, 1, 0],
      [5.72 + wood() * 0.08, 0.183 - wood() * 0.012, 0.032],
    )
  }
  for (const x of [-2.7, -1.35, 0, 1.35, 2.7])
    plank(
      [x, 3.03, 0],
      [0, 0, 1],
      [0, 1, 0],
      [1, 0, 0],
      [4.02, 0.12, 0.07],
      0xd4c6b2,
      6,
    )
  solid([0, 3.05, 0], [5.75, 0.16, 4.08], 6)
  scenery()
  for (let i = 0; i < 2300; i++) {
    const x = rnd() * 35 - 17.5,
      z = rnd() * 47 - 23.5
    const thicket =
      Math.sin(x * 1.6 + z * 0.21) + Math.cos(z * 1.47 - x * 0.52) > 0.84
    if (!thicket && rnd() < 0.52) continue
    const rim = Math.abs(x) > 12.2 || Math.abs(z) > 18.2
    const fern = thicket && rim && rnd() < 0.42,
      r = (fern ? 1.4 : 1) * (0.55 + rnd())
    const shape = fern
      ? [S.Fern, S.FernWide, S.FernSmall][i % 3]
      : rnd() < 0.47
        ? S.Grass
        : S.Turf
    const wide = shape === S.FernWide ? 0.72 : 1
    const plant = put(
      shape,
      [x, relief(x, z) - 0.012, z],
      shape === S.Turf
        ? [1.1 * r, 0.9 * r, 1.1 * r]
        : [r * 1.6 * wide, r * wide, r * 1.6 * wide],
      [0xe2d492, 0xb3c29a, 0xd8c9a0, 0xc4cf9c][Math.floor(dress() * 4)],
      fern ? 7 : shape === S.Turf ? 53 : 8,
      turn(i),
      0.8,
      i,
      fern,
      fern ? 28 : 17,
    )
    if (shape === S.FernWide) plant.thin = { shape: S.Fern, distance: 5 }
    if (shape === S.Turf) plant.thin = { shape: S.TurfFar, distance: 4 }
  }
  // Scanned litter: dry tussocks, fallen branches, bark and mossy stones.
  // Everything stays below ankle height and outside the collision world.
  for (let i = 0; i < 800; i++) {
    const x = dress() * 31 - 15.5,
      z = dress() * 43 - 21.5
    const patch =
      Math.sin(x * 0.9 + 2) + Math.cos(z * 0.8 - x * 0.35) + dress() * 0.9
    if (patch < 0.75) continue
    const r = 0.55 + dress() * 0.75
    const tussock = put(
      dress() < 0.35 ? S.DryGrass : S.DryGrassSmall,
      [x, relief(x, z) - 0.01, z],
      [r * 1.25, r * 0.8, r * 1.25],
      [0xe8dcb4, 0xcfc79a, 0xf0e2c0][i % 3],
      29,
      turn(dress() * 6.28),
      0.8,
      i,
      false,
      20,
    )
    tussock.thin = { shape: S.DryGrassSmall, distance: 4 }
  }
  for (let i = 0; i < 150; i++) {
    const x = dress() * 30 - 15,
      z = dress() * 42 - 21,
      kind = dress()
    const r = 0.5 + dress() * 0.75
    if (kind < 0.42)
      put(
        S.Debris + (i % 2),
        [x, relief(x, z) + 0.004, z],
        [r, r, r],
        0xffffff,
        32,
        turn(dress() * 6.28),
        0.9,
        i,
        true,
        22,
      )
    else if (kind < 0.8)
      put(
        S.Branch + (i % 3),
        [x, relief(x, z) + 0.008, z],
        [r * 0.62, r * 0.5, r],
        0xffffff,
        31,
        turn(dress() * 6.28),
        0.9,
        i,
        true,
        30,
      )
    else {
      const w = 0.05 + dress() ** 2 * 0.14
      put(
        S.Rock + (i % 3),
        [x, relief(x, z) - 0.012, z],
        [w, w * 0.8, w],
        0xffffff,
        30,
        turn(dress() * 6.28),
        0.9,
        i,
        true,
        30,
      )
    }
  }
  for (let j = 0; j < 2000; j++) {
    const x = variation() * 34 - 17,
      z = variation() * 46 - 23
    const edge = Math.abs(x) > 14 || Math.abs(z) > 19
    const thick = Math.sin(x * 1.6 + z * 0.21) + Math.cos(z * 1.47 - x * 0.52)
    if (!edge && thick < 0.28) continue
    const h =
      0.075 + variation() * 0.13 + (edge ? 0.14 : 0.035) * Math.max(0, thick)
    turf(x, z, 1.05, h / 0.125, 16)
  }
  for (const b of boxes) {
    if (b.p[1] < 0) continue
    const [x, , z] = b.p,
      [dx, , dz] = b.half
    for (let j = 0; j < Math.min(30, 6 + (dx + dz) * 3); j++) {
      const side = variation() > 0.5 ? 1 : -1
      const u =
        x +
        (dx > dz
          ? (variation() - 0.5) * 2 * dx
          : (dx + variation() * 0.4) * side)
      const v =
        z +
        (dx > dz
          ? (dz + variation() * 0.4) * side
          : (variation() - 0.5) * 2 * dz)
      const h = 0.13 + variation() * 0.255
      turf(u, v, 0.9, h / 0.15, 18)
      if (variation() < 0.23)
        put(
          S.Fern,
          [u, relief(u, v) - 0.029, v],
          [h * 6, h * 4, h * 6],
          0xe0d288,
          7,
          turn(variation() * 6),
          0.91,
          j,
          false,
          22,
        )
      if (variation() < 0.34)
        put(
          S.Rock + (j % 3),
          [u, relief(u, v) - 0.015, v],
          [h * 0.42, h * 0.36, h * 0.42],
          0xffffff,
          30,
          turn(j),
          0.9,
          j,
          true,
          30,
        )
    }
  }
  for (let i = 0; i < 200; i++) {
    const x = variation() * 30 - 15,
      z = variation() * 42 - 21
    const spread = 1.22 + variation() * 1.12
    put(
      S.Litter,
      [x, relief(x, z) + 0.001, z],
      [spread, 1, spread],
      variation() > 0.45 ? 0x80603f : 0x725434,
      28,
      turn(i),
      0.92,
      i,
      false,
      12,
    )
  }
  // Traces of earlier matches: shot balls, broken shells and emptied pods.
  const played = random(5120)
  const cover = boxes.filter((b) => b.p[1] > 0 && b.half[1] < 1.3)
  for (let i = 0; i < 64; i++) {
    const { p, half } = cover[Math.floor(played() * cover.length)]
    const side = played() < 0.5 ? -1 : 1,
      gap = 0.12 + played() ** 2 * 0.9,
      along = (played() - 0.5) * 2
    const long = half[0] > half[2]
    const x = p[0] + (long ? along * half[0] : side * (half[0] + gap)),
      z = p[2] + (long ? side * (half[2] + gap) : along * half[2])
    if (Math.abs(x) > 14.7 || Math.abs(z) > 20.6) continue
    const c = [0xd9a21c, 0x2a7fa0, 0xc7742c][i % 3]
    if (i % 4 === 0) {
      const dir = played() * 6.28,
        u: V = [Math.sin(dir) * 0.082, 0, Math.cos(dir) * 0.082]
      const y = relief(x, z)
      const a: V = [x - u[0], y + 0.024, z - u[2]],
        b: V = [x + u[0], y + 0.027, z + u[2]]
      beam(a, b, 0.05, 0x4b5053, 14, 0.05, 0.6)
      beam(b, add(b, scale(u, 0.16)), 0.056, c, 14, 0.056, 0.6)
      continue
    }
    for (let j = 0; j < 3 + played() * 7; j++) {
      const r = 0.0165 + played() * 0.001
      put(
        S.Sphere,
        [
          x + (played() - 0.5) * 0.5,
          relief(x, z) + r * (0.35 + played() * 0.6),
          z + (played() - 0.5) * 0.5,
        ],
        [r * 2, r * 1.9, r * 2],
        c,
        34,
        identity,
        0.5,
        j,
        false,
        9,
      )
    }
  }
  return { world, boxes, perches }
}
