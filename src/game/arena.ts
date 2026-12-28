import { Scene, Shape as S } from '../engine/geometry'
import {
  random,
  turn,
  identity,
  add,
  scale,
  basis,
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
  function solid(p: V, size: V, material: number) {
    boxes.push({ p, half: scale(size, 0.5), material })
  }
  const box = (p: V, s: V, m = 2, c = 0xffffff) =>
    put(S.Box, p, s, c, m, identity, 0.78, rnd())
  put(
    S.Box,
    [0, -0.12, 0],
    [110, 0.24, 110],
    0xf0f4ea,
    1,
    identity,
    0.88,
    0,
    false,
  )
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
    if (concrete) {
      box(loc(0, h / 2, 0), sz(w, h, depth), mat, 0xe5dfcc)
      box(
        loc(0, h - 0.026, 0),
        sz(w + 0.008, 0.058, depth + 0.035),
        5,
        0xfff4dd,
      )
    } else {
      const rows = Math.ceil(h / 0.208)
      for (let j = 0; j < rows; j++) {
        const ht = h / rows
        box(
          loc(0, (j + 0.5) * ht, 0),
          sz(w + variation() * 0.045, ht - 0.005, depth - variation() * 0.009),
          2,
          variation() < 0.48 ? 0xffebd9 : 0xe2d1bd,
        )
      }
      box(loc(0, h * 0.5, 0), sz(w - 0.05, h - 0.01, 0.085), 2, 0x3d3832)
      box(
        loc(0, h + 0.012, 0),
        sz(w + 0.046, 0.042, depth + 0.024),
        6,
        0xefd9bf,
      )
    }
    for (const s of [-1, 1]) {
      if (!concrete) {
        box(
          loc(s * (w * 0.5 - 0.18), h * 0.5, 0),
          sz(0.16, h + 0.14, 0.28),
          6,
          0xdecdb7,
        )
        for (let j = 0; j < 2; j++)
          box(
            loc(0, 0.08 + j * (h - 0.16), 0),
            sz(w, 0.034, 0.196),
            6,
            0xcdbeaf,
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
            beam(q, add(q, scale(n, 0.009)), 0.039, 0x6b5d47, 33, 0.039, 0.49)
          }
        const half = w * 0.5 - 0.26
        const a = loc(-half, 0.125, s * 0.125),
          b = loc(-half + Math.min(1.22, w * 0.27), h - 0.114, s * 0.125)
        beam(a, b, 0.066, 0xd3bea0, 6, 0.116, 0.75, S.Box)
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
          sz(0.09, h, depth + 0.008),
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
    for (const y of [0.065, 1.215])
      put(S.Cylinder, [x, y, z], [1.8, 0.13, 1.8], 0xeadcca, 2)
    put(S.Cylinder, [x, 0.64, z], [1.22, 1.07, 1.22], 0xdbcbb7, 6)
    for (let i = 0; i < 10; i++) {
      const a = i * 0.628
      put(
        S.Cylinder,
        [x + Math.sin(a) * 0.73, 1.28, z + Math.cos(a) * 0.73],
        [0.048, 0.025, 0.048],
        0x5f5142,
      )
    }
  }
  function tree(x: number, z: number, playable: boolean) {
    const h = 11 + rnd() * 13,
      w = 0.28 + rnd() * 0.52
    if (playable) solid([x, h / 2, z], [w, h, w], 3)
    const seed = rnd(),
      angle = variation() * 6.28
    const spruce = !playable && seed > 0.26
    const kind = spruce ? S.SpruceWood : S.FirWood
    const radial = playable ? 0.63 + w * 0.38 : 0.44 + 0.38 * seed
    const model: V = [radial, h / 15, radial]
    const foot: V = [x, -0.095, z]
    const axes = turn(angle)
    const wood = put(kind, foot, model, 0xc7b699, 3, axes, 0.89, seed)
    const leaf = put(
      kind + 1,
      foot,
      model,
      seed < 0.4 ? 0xacc19b : 0xc6c69c,
      spruce ? 27 : 9,
      axes,
      0.86,
      seed,
    )
    for (const item of [wood, leaf]) {
      // The sun projects away from the active field on these two edges.
      item.shadow = x >= -21 && z <= 27
      item.center = [x, h * 0.5, z]
      item.r = Math.hypot(h * 0.55, radial * 6.9)
      item.lod = { shape: item.shape + 2, distance: playable ? 23 : 16 }
    }
    if (playable) {
      put(S.Cylinder, [x, 1.29, z], [w * 1.036, 0.072, w * 1.036], 0xa0873c, 14)
      for (let j = 0; j < 9; j++) {
        const dir = j * 0.698 + angle
        const u = Math.sin(dir),
          v = Math.cos(dir),
          l = w * (0.91 + variation() * 0.55)
        const start: V = [x + u * w * 0.2, w * 0.87, z + v * w * 0.2]
        const mid: V = [x + u * w * 0.72, 0.076, z + v * w * 0.72]
        beam(start, mid, w * 0.24, 0xb09e82, 3, w * 0.28)
        beam(mid, [x + u * l, -0.07, z + v * l], w * 0.19, 0xaa9b82, 3, w * 0.2)
      }
    }
  }
  for (const s of [-1, 1]) {
    // Timber boundary, braces and safety poles.
    for (let i = -3; i <= 3; i++) {
      box([s * 15.25, 1.02, i * 6], [0.19, 2.04, 6], 2, 0xbfbcaf)
      box([s * 15.18, 1.9, i * 6 - 3], [0.22, 3.8, 0.2], 6)
    }
    solid([s * 15.25, 1.6, 0], [0.22, 3.2, 43], 2)
    box([0, 1.18, s * 21.2], [30.5, 2.36, 0.2], 2, 0xc6beb0)
    solid([0, 1.5, s * 21.2], [30.5, 3, 0.2], 2)
    for (let j = -3; j <= 3; j++)
      box([j * 4.4, 1.6, s * 21.06], [0.18, 3.2, 0.16], 6)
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
    box([0, 2.67, s * 1.65], [5.16, 0.63, 0.19])
    for (const x of [-2.43, 0, 2.43]) {
      const p: V = [x, 1.5, s * 1.65],
        size: V = [0.18, 3.08, 0.28]
      box(p, size, 6)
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
      if (j < 9)
        tree((j + rnd()) * 4.4 - 20, s * (26.5 + rnd() * 9), false)
    }
  }
  box([0, 3.05, 0], [5.75, 0.16, 4.08], 6)
  solid([0, 3.05, 0], [5.75, 0.16, 4.08], 6)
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
        : S.Sprig
    const wide = shape === S.FernWide ? 0.72 : 1
    const plant = put(
      shape,
      [x, -0.012, z],
      shape === S.Sprig
        ? [6, 2.5, 6]
        : [r * 1.6 * wide, r * wide, r * 1.6 * wide],
      [0xe2d492, 0xb3c29a, 0xd8c9a0, 0xc4cf9c][Math.floor(dress() * 4)],
      fern ? 7 : 8,
      turn(i),
      0.8,
      i,
      fern,
      fern ? 28 : 17,
    )
    if (shape === S.FernWide) plant.thin = { shape: S.Fern, distance: 5 }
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
      [x, -0.01, z],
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
        [x, 0.008, z],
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
        [x, 0.012, z],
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
        [x, -0.012, z],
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
    put(
      S.Blade,
      [x, -0.008, z],
      [0.78, h, 0.76],
      variation() < 0.5 ? 0x858343 : 0x656c35,
      26,
      turn(j),
      0.91,
      j,
      false,
      16,
    )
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
      put(
        S.Blade,
        [u, -0.007, v],
        [0.67, h, 0.66],
        variation() < 0.5 ? 0x929052 : 0x646d39,
        26,
        turn(j),
        0.87,
        j,
        false,
        18,
      )
      if (variation() < 0.23)
        put(
          S.Fern,
          [u, -0.029, v],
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
          [u, -0.015, v],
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
      [x, 0.001, z],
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
      const a: V = [x - u[0], 0.024, z - u[2]],
        b: V = [x + u[0], 0.027, z + u[2]]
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
          r * (0.25 + played() * 0.6),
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
  return { world, boxes }
}
