import {
  random,
  add,
  sub,
  unit,
  len,
  cross,
  scale,
  up,
  identity,
  type Basis,
  type V,
} from "./math";
export type Mesh = { vertices: Float32Array; indices: Uint32Array };
export const enum Shape {
  Box,
  Cylinder,
  Sphere,
  Card,
  Fern,
  Grass,
  Sprig,
  Pod,
  Athlete,
  Litter,
  // Built from boards: warped, chipped and never quite the same.
  Board,
  BoardB,
  BoardC,
  Post,
  PostB,
  // The same five boards for the distance and for shadows.
  BoardFar,
  BoardFarB,
  BoardFarC,
  PostFar,
  PostFarB,
  Slab,
  Flange,
  Terrain,
  // Scanned firs (tools/bake/trees.py); each near mesh precedes its far one.
  TallLimb,
  TallLimbFar,
  TallLeaf,
  TallLeafFar,
  TallTrunk,
  TallTrunkFar,
  TallBLimb,
  TallBLimbFar,
  TallBLeaf,
  TallBLeafFar,
  TallBTrunk,
  TallBTrunkFar,
  YoungLimb,
  YoungLimbFar,
  YoungLeaf,
  YoungLeafFar,
  YoungBLimb,
  YoungBLimbFar,
  YoungBLeaf,
  YoungBLeafFar,
  YoungCLimb,
  YoungCLimbFar,
  YoungCLeaf,
  YoungCLeafFar,
  Stump,
  Log,
  Roots,
  Tyre,
  Barrel,
  Drum,
  Shrub,
  ShrubB,
  Nettle,
  Weed,
  WeedB,
  Turf,
  TurfFar,
  Rock,
  RockB,
  RockC,
  Branch,
  BranchB,
  BranchC,
  Debris,
  DebrisB,
  FernWide,
  FernSmall,
  DryGrass,
  DryGrassSmall,
  // Sculpted equipment (tools/bake/sculpt.py); each near mesh precedes its far one.
  GunMetal,
  GunMetalFar,
  GunRubber,
  GunRubberFar,
  GunSteel,
  GunSteelFar,
  GunAccent,
  GunAccentFar,
  GunLoader,
  GunLoaderFar,
  HandRight,
  HandRightFar,
  GuardRight,
  GuardRightFar,
  HandLeft,
  HandLeftFar,
  GuardLeft,
  GuardLeftFar,
  HandOpen,
  HandOpenFar,
  GuardOpen,
  GuardOpenFar,
  Helmet,
  HelmetFar,
  HelmetLens,
  HelmetLensFar,
  HelmetSeal,
  HelmetSealFar,
  HelmetBadge,
  HelmetBadgeFar,
  Pods,
  PodsFar,
  Harness,
  HarnessFar,
  Armband,
  ArmbandFar,
  Sleeve,
  Gauntlet,
  Cuff,
  Piping,
  PodTube,
}
export const STRIDE = 28;
export type Item = {
  shape: Shape;
  p: V;
  r: number;
  data: number[];
  center?: V;
  lod?: { shape: Shape; distance: number };
  // Small plants fade to a lighter mesh that sits on the same spot.
  thin?: { shape: Shape; distance: number };
  palette?: number;
  // Casts a shadow without being drawn: the player's own body.
  ghost?: boolean;
  shadow: boolean;
  range: number;
};
export class Scene {
  items: Item[] = [];
  view = false;
  bones: number[] = [];
  put(
    shape: Shape,
    p: V,
    size: V,
    color: number,
    mat = 0,
    b: Basis = identity,
    rough = 0.76,
    seed = 0,
    shadow = true,
    range = 120,
  ) {
    const data = [
      ...scale(b[0], size[0]),
      mat,
      ...scale(b[1], size[1]),
      rough,
      ...scale(b[2], size[2]),
      seed,
      ...p,
      +this.view,
      (color >> 16) / 255,
      ((color >> 8) & 255) / 255,
      (color & 255) / 255,
      // Tells the shader how to unwrap planks and round their edges.
      shape === Shape.Box
        ? 1
        : shape === Shape.Cylinder
          ? 2
          : shape >= Shape.Board && shape <= Shape.Flange
            ? 3
            : 0,
      0,
      0,
      0,
      0,
      // Displacement since the previous frame, then the dithered fade.
      0,
      0,
      0,
      1,
    ];
    const item: Item = {
      shape,
      p,
      r: Math.max(...size) * (shape >= Shape.Fern ? 1.3 : 0.88),
      data,
      shadow: shadow && !this.view,
      range,
    };
    this.items.push(item);
    return item;
  }
  beam(
    a: V,
    b: V,
    w: number,
    color: number,
    mat = 0,
    h = w,
    rough = 0.7,
    shape = Shape.Cylinder,
  ) {
    const y = unit(sub(b, a)),
      x = unit(cross(y, Math.abs(y[1]) > 0.99 ? [0, 0, 1] : up));
    return this.put(
      shape,
      scale(add(a, b), 0.5),
      [w, len(sub(b, a)), h],
      color,
      mat,
      [x, y, cross(x, y)],
      rough,
    );
  }
}
function grid(
  sx: number,
  sy: number,
  fn: (u: number, v: number) => number[],
  out = { v: [] as number[], i: [] as number[] },
) {
  const offset = out.v.length / 8;
  for (let y = 0; y <= sy; y++)
    for (let x = 0; x <= sx; x++) {
      out.v.push(...fn(x / sx, y / sy));
      const a = offset + y * (sx + 1) + x;
      if (x < sx && y < sy)
        out.i.push(a, a + 1, a + sx + 1, a + 1, a + sx + 2, a + sx + 1);
    }
  return out;
}
function mesh(m: ReturnType<typeof grid>): Mesh {
  return { vertices: new Float32Array(m.v), indices: new Uint32Array(m.i) };
}
function box(card = false) {
  const m = { v: [] as number[], i: [] as number[] };
  for (const n of (card
    ? [[0, 0, 1]]
    : [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 0, 1],
        [0, 0, -1],
        [0, 1, 0],
        [0, -1, 0],
      ]) as V[]) {
    const x = cross(n[1] ? [0, 0, -1] : up, n),
      y = cross(n, x);
    grid(
      1,
      1,
      (u, v) => [
        ...add(
          scale(n, card ? 0 : 0.5),
          add(scale(x, u - 0.5), scale(y, 0.5 - v)),
        ),
        ...n,
        u,
        v,
      ],
      m,
    );
  }
  return mesh(m);
}
function spindle(type: number) {
  const cylinder = type === 0;
  const ring = [
    [0, -0.5, 0, -1],
    [0.48, -0.5, 0, -1],
    [0.5, -0.48, 1, 0],
    [0.5, 0.48, 1, 0],
    [0.48, 0.5, 0, 1],
    [0, 0.5, 0, 1],
  ];
  return mesh(
    grid(cylinder ? 28 : 18, cylinder ? 5 : 12, (u, v) => {
      const a = u * Math.PI * 2,
        s = Math.sin(a),
        c = Math.cos(a),
        t = (v - 0.5) * Math.PI;
      const [r, y, n, h] = cylinder
        ? ring[Math.round(v * 5)]
        : [0.5 * Math.cos(t), 0.5 * Math.sin(t), Math.cos(t), Math.sin(t)];
      const wide = type === 2 ? 1 + 0.32 * y : 1;
      return [
        s * r * wide,
        y,
        c * r * wide,
        ...unit([s * n, h, c * n]),
        u,
        1 - v,
      ];
    }),
  );
}
// Smooth noise along one line, for edges that wander.
function wander(seed: number) {
  const rnd = random(seed),
    knots = Array.from({ length: 64 }, () => rnd() * 2 - 1);
  return (t: number) => {
    const i = Math.floor(t),
      f = t - i,
      u = f * f * (3 - 2 * f);
    return (
      knots[((i % 64) + 64) % 64] * (1 - u) + knots[(((i + 1) % 64) + 64) % 64] * u
    );
  };
}
// Fills in normals from the triangles; vertices are not shared between faces.
function facet(m: { v: number[]; i: number[] }) {
  const n = new Float32Array(m.v.length);
  const at = (i: number): V => [m.v[i * 8], m.v[i * 8 + 1], m.v[i * 8 + 2]];
  for (let k = 0; k < m.i.length; k += 3) {
    const [a, b, c] = [m.i[k], m.i[k + 1], m.i[k + 2]];
    const q = cross(sub(at(b), at(a)), sub(at(c), at(a)));
    for (const i of [a, b, c]) for (const d of [0, 1, 2]) n[i * 8 + d] += q[d];
  }
  for (let i = 0; i < m.v.length; i += 8) {
    const q = unit([n[i], n[i + 1], n[i + 2]]);
    for (const d of [0, 1, 2]) m.v[i + 3 + d] = q[d];
  }
  return m;
}
// One sawn board along x, in a unit box so that any size can be drawn from it.
// u carries 2 + the face's axis: the shader unwraps the grain with it.
function board(
  seed: number,
  edge: number,
  bow: number,
  chip: number,
  steps = [26, 6, 3],
) {
  const rnd = random(900 + seed * 77);
  const [top, low, warp, twist, face] = [1, 2, 3, 4, 5].map((k) =>
    wander(seed * 31 + k),
  );
  const chips = Array.from({ length: 7 }, () => ({
    x: rnd() - 0.5,
    y: rnd() < 0.5 ? 1 : -1,
    z: rnd() < 0.5 ? 1 : -1,
    w: 0.008 + rnd() * 0.022,
    d: chip * (0.4 + rnd()),
  }));
  // Boards split and wear most at their ends.
  for (const x of [-0.5, 0.5])
    chips.push({ x, y: rnd() < 0.5 ? 1 : -1, z: 1, w: 0.02, d: chip * 1.6 });
  const shape = (x: number, y: number, z: number): V => {
    const sy = Math.sign(y),
      ey = Math.abs(y) * 2,
      ez = Math.abs(z) * 2;
    let h = y + edge * ey * ey * ((y > 0 ? top(x * 9 + 20) : low(x * 9 + 20)) +
          0.45 * (y > 0 ? low(x * 31 + 7) : top(x * 31 + 7)));
    let d = z;
    for (const c of chips) {
      const near = Math.exp(-(((x - c.x) / c.w) ** 2));
      if (sy === c.y) h -= sy * c.d * near * ey ** 6 * (z * c.z > 0 ? 1 : 0.35);
      if (z * c.z > 0) d -= Math.sign(z) * c.d * near * ez ** 4 * ey ** 6;
    }
    // Rounded arrises, then the slow bow and twist of dry timber.
    const round = 0.09 * ey ** 10 * ez ** 10;
    h -= sy * round * 0.45;
    d -= Math.sign(z) * round;
    d += bow * (warp(x * 2.2 + 9) * 0.6 + twist(x * 1.7 + 4) * y * 1.1);
    d += 0.03 * face(x * 13 + y * 5 + 30) * (bow > 0.1 ? 1 : 0.25);
    return [x + 0.0025 * low(y * 9 + z * 3 + 40) * Math.abs(x) * 2, h, d];
  };
  const m = { v: [] as number[], i: [] as number[] };
  // Denser towards the edges, where the shape changes.
  const ease = (t: number) => {
    const u = t * 2 - 1;
    return 0.5 * Math.sign(u) * (1 - (1 - Math.abs(u)) ** 1.8);
  };
  for (const axis of [0, 1, 2])
    for (const s of [-1, 1]) {
      const a = (axis + 1) % 3,
        b = (axis + 2) % 3;
      grid(
        steps[a],
        steps[b],
        (u, v) => {
          const p: V = [0, 0, 0];
          p[axis] = s * 0.5;
          p[a] = (a === 0 ? u - 0.5 : ease(u)) * s;
          p[b] = b === 0 ? v - 0.5 : ease(v);
          return [...shape(...p), 0, 0, 0, 2 + axis, 0];
        },
        m,
      );
    }
  // grid() winds for a flipped v, so turn the triangles outwards.
  return mesh(facet(outward(m)));
}
function outward(m: { v: number[]; i: number[] }) {
  for (let k = 0; k < m.i.length; k += 3) {
    const p = [0, 1, 2].map((j): V => {
      const i = m.i[k + j] * 8;
      return [m.v[i], m.v[i + 1], m.v[i + 2]];
    });
    const axis = m.v[m.i[k] * 8 + 6] - 2;
    const n = cross(sub(p[1], p[0]), sub(p[2], p[0]));
    if (n[axis] * (p[0][axis] + p[1][axis] + p[2][axis]) < 0)
      [m.i[k + 1], m.i[k + 2]] = [m.i[k + 2], m.i[k + 1]];
  }
  return m;
}
// The end of a cable reel: nine planks sawn to a circle.
function flange() {
  const m = { v: [] as number[], i: [] as number[] },
    rnd = random(61),
    n = 9;
  for (let k = 0; k < n; k++) {
    const gap = 0.0025 + rnd() * 0.003,
      a = -0.5 + k / n + gap,
      b = -0.5 + (k + 1) / n - gap,
      lift = (rnd() - 0.5) * 0.09;
    const half = (z: number) => Math.sqrt(Math.max(0.0004, 0.25 - z * z));
    for (const s of [-1, 1])
      grid(
        14,
        6,
        (u, v) => {
          const z = a + (b - a) * v,
            x = (u - 0.5) * 2 * half(z),
            e = Math.max(Math.abs(v * 2 - 1), Math.abs(u * 2 - 1)) ** 12;
          return [x, s * (0.5 - 0.07 * e) + lift, z, 0, 0, 0, 3, k + 1];
        },
        m,
      );
    for (const s of [-1, 1]) {
      grid(6, 2, (u, v) => {
        const z = a + (b - a) * u;
        return [s * half(z), (v - 0.5) * 0.9 + lift, z, 0, 0, 0, 2, k + 1];
      }, m);
      grid(14, 1, (u, v) => {
        const z = s < 0 ? a : b;
        return [(u - 0.5) * 2 * half(z), (v - 0.5) * 0.9 + lift, z, 0, 0, 0, 4, k + 1];
      }, m);
    }
  }
  return mesh(facet(outwardFrom(m, n)));
}
function outwardFrom(m: { v: number[]; i: number[] }, n: number) {
  for (let k = 0; k < m.i.length; k += 3) {
    const p = [0, 1, 2].map((j): V => {
      const i = m.i[k + j] * 8;
      return [m.v[i], m.v[i + 1], m.v[i + 2]];
    });
    const axis = m.v[m.i[k] * 8 + 6] - 2;
    const c = scale(add(add(p[0], p[1]), p[2]), 1 / 3);
    const lane = -0.5 + (Math.floor((c[2] + 0.5) * n) + 0.5) / n;
    const side = axis === 2 ? c[2] - lane : c[axis];
    const q = cross(sub(p[1], p[0]), sub(p[2], p[0]));
    if (q[axis] * side < 0) [m.i[k + 1], m.i[k + 2]] = [m.i[k + 2], m.i[k + 1]];
  }
  return m;
}
// Gentle bumps inside the field, a bank behind the fence. Collisions stay flat,
// so the playable part never departs more than three centimetres from zero.
export function relief(x: number, z: number) {
  const s = Math.sin,
    c = Math.cos;
  const soft =
    0.012 * s(x * 0.83 + 1.3 * s(z * 0.41)) * c(z * 0.71 + 0.9) +
    0.008 * s(x * 2.3 + z * 1.1) * s(z * 1.9 - x * 0.7) +
    0.004 * s(x * 5.1 + 2 * s(z * 1.7)) * c(z * 4.3) -
    0.006;
  const out = Math.max(0, Math.hypot(Math.max(0, Math.abs(x) - 16), Math.max(0, Math.abs(z) - 22)));
  const bank = 1 - Math.exp(-((out / 9) ** 2));
  return (
    soft +
    bank * (1.1 + 0.5 * s(x * 0.19 + 2) * c(z * 0.16) + 0.35 * s(x * 0.4 + z * 0.33)) +
    0.02 * out
  );
}
function terrain() {
  const line = (inner: number, step: number) => {
    const a: number[] = [];
    for (let t = -inner; t <= inner + 1e-6; t += step) a.push(t);
    for (let t = inner, d = step; t < 55; ) {
      d = Math.min(1.6, d * 1.25);
      t = Math.min(55, t + d);
      a.push(t);
      a.unshift(-t);
    }
    return a;
  };
  const xs = line(17, 0.2),
    zs = line(23, 0.2);
  const vertices = new Float32Array(xs.length * zs.length * 8),
    indices: number[] = [];
  zs.forEach((z, j) =>
    xs.forEach((x, i) => {
      const at = j * xs.length + i,
        e = 0.05;
      vertices.set(
        [
          x,
          relief(x, z),
          z,
          ...unit([
            relief(x - e, z) - relief(x + e, z),
            2 * e,
            relief(x, z - e) - relief(x, z + e),
          ]),
          0,
          0,
        ],
        at * 8,
      );
      if (i + 1 < xs.length && j + 1 < zs.length) {
        const w = xs.length;
        indices.push(at, at + w, at + 1, at + 1, at + w, at + w + 1);
      }
    }),
  );
  return { vertices, indices: new Uint32Array(indices) };
}
async function load(name: string): Promise<Mesh> {
  const a = new Float32Array(
    await (await fetch("/assets/" + name + ".mesh")).arrayBuffer(),
  );
  const end = 1 + 8 * a[0];
  return { vertices: a.slice(1, end), indices: new Uint32Array(a.slice(end)) };
}
// A clump shares one draw and one transform across many tiny ground shoots.
async function clump() {
  const { vertices, indices } = await load("grass_medium_0111");
  const out = { v: [] as number[], i: [] as number[] },
    rnd = random(714);
  for (let j = 0; j < 10; j++) {
    const a = rnd() * 6.28,
      dx = (rnd() - 0.5) * 0.105,
      dz = (rnd() - 0.5) * 0.105,
      h = 0.52 + rnd() * 0.67;
    const base = out.v.length / 8;
    for (let i = 0; i < vertices.length; i += 8) {
      const [x, y, z, nx, ny, nz, u, v] = vertices.subarray(i, i + 8);
      out.v.push(
        x * Math.cos(a) + z * Math.sin(a) + dx,
        y * h,
        z * Math.cos(a) - x * Math.sin(a) + dz,
        nx,
        ny,
        nz,
        u,
        v,
      );
    }
    for (const i of indices) out.i.push(base + i);
  }
  return mesh(out);
}
export async function shapes() {
  return Promise.all([
    box(),
    spindle(0),
    spindle(1),
    box(true),
    load("fern_022"),
    load("grass_medium_014"),
    clump(),
    spindle(2),
    load("athlete"),
    ...groundMeshes(),
    ...[
      [26, 6, 3],
      [9, 3, 1],
    ].flatMap((steps) => [
      ...[0, 1, 2].map((i) => board(i, 0.016, 0.16, 0.085, steps)),
      ...[3, 4].map((i) => board(i, 0.012, 0.05, 0.045, steps)),
    ]),
    board(5, 0.012, 0.012, 0.024),
    flange(),
    terrain(),
    ...["tall0", "tall1", "young0", "young1", "young2"].flatMap((tree) =>
      (tree[0] === "t" ? ["limb", "leaf", "trunk"] : ["limb", "leaf"]).flatMap(
        (part) => [load(tree + part), load(tree + part + "-far")],
      ),
    ),
    ...[
      "stump",
      "log",
      "roots",
      "tyre",
      "barrel",
      "drum",
      "shrub0",
      "shrub1",
      "nettle",
      "weed0",
      "weed1",
      "turf",
      "turf-far",
      "rock0",
      "rock1",
      "rock2",
      "branch0",
      "branch1",
      "branch2",
      "debris0",
      "debris1",
      "fern_a",
      "fern_b",
      "grass_dry",
      "grass_dry_low",
    ].map(load),
    ...sculpted.flatMap((name) => [load(name), load(name + "-far")]),
    ...held.map(load),
  ]);
}

// Same order as the enum above.
const sculpted = [
  "gun-metal",
  "gun-rubber",
  "gun-steel",
  "gun-accent",
  "gun-loader",
  "hand-right",
  "guard-right",
  "hand-left",
  "guard-left",
  "hand-open",
  "guard-open",
  "helmet",
  "helmet-lens",
  "helmet-seal",
  "helmet-badge",
  "pods",
  "harness",
  "armband",
];
const held = ["sleeve", "gauntlet", "cuff", "piping", "pod"];
function groundMeshes(): Mesh[] {
  const rng = random(38);
  // Curled leaf litter, twigs and needles, batched by patch.
  const litter = { v: [] as number[], i: [] as number[] };
  for (let i = 0; i < 64; i++) {
    const angle = rng() * Math.PI * 2,
      x = rng() - 0.5,
      z = rng() - 0.5,
      h = rng() * 0.008;
    const twig = i % 5 === 0,
      w = twig ? 0.003 : 0.008 + rng() * 0.01,
      l = twig ? 0.066 + rng() * 0.094 : 0.025 + rng() * 0.04;
    const c = Math.cos(angle),
      s = Math.sin(angle),
      shade = rng();
    grid(
      2,
      2,
      (u, v) => {
        const along = (v - 0.5) * l,
          across = (u - 0.5) * w * (twig ? 1 : 1 - 0.93 * Math.abs(v * 2 - 1));
        const lift = twig ? 0.004 : Math.abs(u - 0.5) * 0.009 + 0.008 * v * v;
        return [
          x + c * along - s * across,
          h + lift,
          z + s * along + c * across,
          -s * (0.5 - u),
          0.8,
          c * (0.5 - u),
          shade,
          twig ? 0 : u,
        ];
      },
      litter,
    );
  }
  return [mesh(litter)];
}
