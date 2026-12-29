import motion from "./motion.json";
import {
  atPivot,
  blend,
  clipPose,
  compose,
  local,
  mixPose,
  reach,
  rotation,
  smooth,
  transform as point,
  writePose,
  alongZ,
  type Pose,
} from "../engine/pose";
import { Scene, Shape as S } from "../engine/geometry";
import {
  basis,
  direction,
  
  type V,
  type Basis,
  add,
  len,
  scale,
  sub,
  unit,
  dot,
  cross,
  rotate,
  turn,
  identity,
  clamp,
  type Camera,
} from "../engine/math";
import { bands, paint, stain } from "./arena";
import type { Match, Player, Event } from "./match";
// Places a sculpted part, with its light version for distance and shadows.
function part(
  s: Scene,
  shape: S,
  at: Pose,
  color: number,
  mat: number,
  rough: number,
  reach: number,
  {
    seed = 0,
    middle,
    detail = false,
    far = true,
  }: {
    seed?: number;
    middle?: V;
    detail?: boolean;
    far?: boolean;
  } = {},
) {
  // Small fittings are neither seen nor cast a readable shadow from afar.
  const item = s.put(
    shape,
    at.p,
    [1, 1, 1],
    color,
    mat,
    at.b,
    rough,
    seed,
    !detail,
    detail ? 34 : 120,
  );
  item.r = reach;
  if (middle) item.center = point(at, middle);
  if (far && !s.view) item.lod = { shape: (shape + 1) as S, distance: 5.5 };
  return item;
}
const Finish = {
  Metal: 35,
  Polymer: 36,
  Steel: 37,
  Shell: 38,
  Glove: 39,
  Nylon: 40,
  Paint: 41,
  Camo: 42,
} as const;
function marker(s: Scene, at: Pose, team: number) {
  part(s, S.GunMetal, at, 0x2f3335, Finish.Metal, 0.42, 0.52);
  part(s, S.GunRubber, at, 0x1b1d1e, Finish.Polymer, 0.68, 0.42);
  part(s, S.GunLoader, at, 0x2b2f30, Finish.Shell, 0.5, 0.26);
  part(s, S.GunSteel, at, 0x8c8a84, Finish.Steel, 0.3, 0.5, { detail: true });
  part(s, S.GunAccent, at, bands[team], Finish.Paint, 0.45, 0.24, {
    detail: true,
  });
}
// Where each gripping hand sits on the marker and where its wrist leaves it.
const rightHold = local([0, -0.083, 0.038], turn(0, 0.22)),
  leftHold = local([0, -0.085, -0.126]);
const wrist = (side: number): V => [side * 0.066, -0.044, 0.082];
function glove(s: Scene, at: Pose, shape: S) {
  part(s, shape, at, 0x494842, Finish.Glove, 0.74, 0.14);
  part(s, (shape + 2) as S, at, 0x1d2021, Finish.Polymer, 0.6, 0.14, {
    detail: true,
  });
}
const joints = motion.pivot as V[];
const size: V = [1, 1, 1];

function athlete(s: Scene, a: Player, time: number) {
  const first = s.items.length;
  const since = a.out ? time - a.outAt : 0;
  const signal = a.out ? smooth((since - 0.16) / 0.52) : 0;
  const lie = a.prone,
    flat = smooth(lie * 3.5);
  const gait = a.gait * (1 - signal) * (1 - lie);
  const airborne = a.v[1] !== 0 && !a.out ? clamp(a.p[1] / 0.3) * (1 - lie) : 0;
  const crawl = clamp(a.speed / 0.9) * lie * (1 - signal);
  // Velocity seen from the torso leans the whole figure.
  const side = dot(a.v, rotate(turn(a.yaw), [1, 0, 0])) * (1 - signal);
  // The ball shoves the body away from the side it struck.
  const jolt = a.out ? 0.42 * Math.exp(-5.5 * since) * smooth(since / 0.07) : 0;
  const struck = unit(sub(a.impact, add(a.p, [0, a.eye * 0.75, 0])));
  const shove = [
    dot(struck, rotate(turn(a.yaw), [1, 0, 0])) * jolt,
    dot(struck, rotate(turn(a.yaw), [0, 0, 1])) * jolt,
  ];
  const run = smooth((a.speed - 1.5) / 1.85);
  const phase = a.cycle + a.id * 0.287;
  const pose: Pose[] = Array.from({ length: 24 }, () => local([0, 0, 0]));
  const root = local(add(a.p, [0, -0.009, 0]), turn(a.yaw));
  const legYaw = local([0, 0, 0], turn(a.lowerYaw));
  for (let i = 0; i <= 8; i++) {
    const rest = local([0, 0, 0]);
    const moving = mixPose(
      clipPose(motion.walk, i, phase),
      clipPose(motion.run, i, phase - 0.016),
      joints[i],
      run,
    );
    pose[i] = compose(legYaw, mixPose(rest, moving, joints[i], gait));
  }
  const duck = clamp((1.56 - a.eye) / 0.48) * (1 - signal) * (1 - flat);
  const hip = add(point(pose[0], joints[0]), [0, -duck * 0.397, duck * 0.074]);
  if (duck > 0.001 || airborne > 0.001) {
    // Lower the pelvis while keeping each ankle on its original footfall.
    pose[0] = atPivot(joints[0], hip, pose[0].b);
    for (const i of [1, 5]) {
      const top = point(pose[0], joints[i]),
        ankle = add(point(pose[i + 2], joints[i + 2]), [
          0,
          airborne * (i === 1 ? 0.2 : 0.11),
          airborne * 0.12,
        ]);
      const thigh = sub(joints[i + 1], joints[i]),
        shin = sub(joints[i + 2], joints[i + 1]);
      const pole = rotate(legYaw.b, [i === 1 ? -0.28 : 0.28, 0.03, -1]);
      const knee = reach(top, ankle, pole, len(thigh), len(shin));
      const ik = smooth(Math.max(duck, airborne) * 5);
      pose[i] = mixPose(
        pose[i],
        atPivot(joints[i], top, rotation(thigh, sub(knee, top))),
        joints[i],
        ik,
      );
      pose[i + 1] = mixPose(
        pose[i + 1],
        atPivot(joints[i + 1], knee, rotation(shin, sub(ankle, knee))),
        joints[i + 1],
        ik,
      );
      if (airborne > 0.001)
        for (const j of [i + 2, i + 3])
          pose[j] = atPivot(
            joints[i + 2],
            ankle,
            turn(a.lowerYaw, -0.45 * airborne),
          );
    }
  }
  // Prone: the head leads, the hips sink behind it and the legs trail on the
  // ground, folding and stretching in turns while the player crawls.
  const twist = Math.atan2(
    Math.sin(a.bodyYaw - a.yaw),
    Math.cos(a.bodyYaw - a.yaw),
  );
  const heading = turn(twist),
    behind = rotate(heading, [0, 0, 1]);
  const pull = Math.sin(phase * Math.PI * 2);
  let slope = 0;
  if (flat > 0) {
    const torso = len(sub(joints[16], joints[0]));
    const shoulders = a.eye - 0.17;
    const pelvis = joints[0][1] + (0.15 - joints[0][1]) * smooth(lie);
    slope = Math.acos(clamp((shoulders - pelvis) / torso, 0.05, 0.995));
    const at = add(
      [0, pelvis, 0.02],
      scale(behind, Math.sin(slope) * torso),
    ) as V;
    pose[0] = mixPose(
      pose[0],
      atPivot(joints[0], at, turn(twist, -slope, 0.16 * pull * crawl)),
      joints[0],
      flat,
    );
    for (const i of [1, 5]) {
      const out = i === 1 ? -1 : 1;
      const top = point(pose[0], joints[i]);
      const thigh = sub(joints[i + 1], joints[i]),
        shin = sub(joints[i + 2], joints[i + 1]);
      const reachable = (len(thigh) + len(shin)) * 0.985;
      const fold = Math.max(0, out * pull) * 0.34 * crawl;
      const floor = 0.11 + (a.dive > 0 && a.v[1] !== 0 ? 0.1 : 0);
      const drop = Math.max(0, top[1] - floor);
      const back =
        Math.sqrt(Math.max(0.01, reachable * reachable - drop * drop)) *
          smooth(lie * 1.6) -
        fold;
      const ankle = add(
        add([top[0], floor, top[2]], scale(behind, back)),
        rotate(heading, [out * (0.09 * lie + fold * 0.6), 0, 0]),
      );
      const pole = rotate(
        heading,
        blend([out * 0.25, -0.1, -1], [out, -0.12, -0.35], smooth(lie)),
      );
      const knee = reach(top, ankle, pole, len(thigh), len(shin));
      pose[i] = mixPose(
        pose[i],
        atPivot(joints[i], top, rotation(thigh, sub(knee, top))),
        joints[i],
        flat,
      );
      pose[i + 1] = mixPose(
        pose[i + 1],
        atPivot(joints[i + 1], knee, rotation(shin, sub(ankle, knee))),
        joints[i + 1],
        flat,
      );
      // Toes dig in, heels up.
      const sole = atPivot(
        joints[i + 2],
        ankle,
        turn(twist, -1.3 * smooth(lie)),
      );
      for (const j of [i + 2, i + 3])
        pose[j] = mixPose(pose[j], sole, joints[i + 2], flat);
    }
  }
  const swing = Math.sin(phase * Math.PI * 2) * gait;
  const breathing = Math.sin(time * 2.53 + a.id) * 0.007;
  const lean = -0.157 - 0.136 * run * gait + signal * 0.19 - 0.26 * duck;
  const upright = atPivot(
    joints[0],
    add(hip, [0, breathing, 0]),
    turn(
      0.07 * swing + 0.14 + a.lowerYaw * 0.19,
      lean - shove[1],
      0.039 * swing -
        clamp(side * 0.026, -0.12, 0.12) +
        shove[0] +
        0.013 * Math.sin(time * 0.71 + a.id * 2),
    ),
  );
  const spine =
    flat > 0
      ? mixPose(
          upright,
          atPivot(
            joints[0],
            point(pose[0], joints[0]),
            turn(twist * 0.6 + shove[0], 0.1 - slope, 0.2 * pull * crawl),
          ),
          joints[0],
          flat,
        )
      : upright;
  pose[9] = mixPose(pose[0], spine, joints[9], 0.54);
  pose[10] = mixPose(pose[0], spine, joints[10], 0.86);
  for (const i of [11, 12, 16, 17, 18, 19, 20]) pose[i] = spine;
  const neck = point(spine, joints[16]);
  const head = add(neck, [0.016, 0.14, -0.045]);
  const aim = a.pitch - 0.095 * run * gait - 0.93 * signal + 0.031 * a.recoil;
  // Reloading: the support hand fetches a pod and tips it into the loader.
  const refill = a.reload > 0 && !a.out ? 1 - a.reload / 1.75 : 0;
  const step = (from: number, span: number) => smooth((refill - from) / span);
  const load = refill ? step(0, 0.16) - step(0.8, 0.2) : 0;
  const lifted = refill ? step(0.2, 0.2) - step(0.72, 0.14) : 0;
  const markerPose = local(
    add(neck, [
      0.067 + 0.015 * swing,
      0.014 -
        0.028 * run * gait -
        0.148 * signal +
        0.05 * lie -
        0.05 * load +
        0.02 * pull * crawl,
      -0.281 + 0.038 * a.recoil - 0.07 * (a.dive > 0 ? lie : 0),
    ]),
    turn(
      a.lowerYaw * 0.05 - 0.1 + 0.07 * pull * crawl,
      aim + 0.16 * load,
      -0.14 - 0.16 * signal + 0.42 * load,
    ),
  );
  const worldMarker = compose(root, markerPose);
  for (const side of [-1, 1]) {
    const i = side < 0 ? 13 : 21;
    const shoulder = point(spine, joints[i]);
    const hold = side < 0 ? leftHold : rightHold;
    const grip = point(markerPose, point(hold, wrist(side)));
    const target =
      side < 0
        ? blend(
            blend(
              grip,
              blend(
                add(neck, [-0.2, -0.46 + 0.36 * lie, 0.06]),
                point(markerPose, [-0.05, 0.27, -0.02]),
                lifted,
              ),
              load,
            ),
            add(neck, [
              -0.326 + 0.05 * Math.sin(since * 7),
              0.436 - 0.12 * lie,
              0,
            ]),
            signal,
          )
        : grip;
    if (side < 0 && lifted > 0.02) {
      const mouth = point(markerPose, [0, 0.215, 0.003]);
      const tail = add(target, scale(unit(sub(target, mouth)), 0.13));
      s.beam(point(root, mouth), point(root, tail), 0.062, 0x676b60, 14);
    }
    const elbow = reach(
      shoulder,
      target,
      blend([side * 0.65, -1, 0.26], [side, -0.22, 0.45], lie),
      0.241,
      0.249,
    );
    const upper = atPivot(
      joints[i],
      shoulder,
      rotation(sub(joints[i + 1], joints[i]), sub(elbow, shoulder)),
    );
    const lower = atPivot(
      joints[i + 1],
      elbow,
      rotation(sub(joints[i + 2], joints[i + 1]), sub(target, elbow)),
    );
    pose[i] = upper;
    pose[i + 1] = lower;
    pose[i + 2] = lower;
    // Off the marker, the hand follows the line of the forearm.
    const free = side < 0 ? Math.max(load, signal) : 0;
    const along = alongZ(target, elbow);
    const loose = local(sub(target, rotate(along, wrist(side))), along);
    const hand = mixPose(compose(markerPose, hold), loose, [0, 0, 0], free);
    glove(
      s,
      compose(root, hand),
      side > 0 ? S.HandRight : free > 0.5 ? S.HandOpen : S.HandLeft,
    );
    const axis = unit(sub(elbow, shoulder));
    const across = unit(cross(axis, [0, 0, 1]));
    part(
      s,
      S.Armband,
      compose(
        root,
        local(blend(shoulder, elbow, 0.48), [
          across,
          axis,
          cross(across, axis),
        ]),
      ),
      a.team ? 0x2199c6 : 0xe5ac1a,
      Finish.Nylon,
      0.8,
      0.1,
    );
  }
  const body = s.put(
    S.Athlete,
    root.p,
    size,
    a.team ? 0x8796a2 : 0xb5b6a1,
    18,
    root.b,
  );
  body.palette = s.bones.length / 16;
  body.r = 1.88;
  for (const joint of pose) writePose(s.bones, joint);
  const cap = compose(
    root,
    local(head, turn(0.045 * swing, a.pitch * 0.68 - 0.07, 0.035 * swing)),
  );
  part(s, S.Helmet, cap, 0x303333, Finish.Polymer, 0.52, 0.24);
  part(s, S.HelmetSeal, cap, 0x151718, Finish.Polymer, 0.78, 0.22);
  part(s, S.HelmetLens, cap, a.team ? 0x326778 : 0xa5723b, 22, 0.18, 0.2, {
    detail: true,
  });
  part(s, S.HelmetBadge, cap, bands[a.team], Finish.Paint, 0.5, 0.2, {
    detail: true,
  });
  const jersey = compose(root, spine);
  const middle: V = [0, 1.13, 0.13];
  part(s, S.Pods, jersey, 0x4a4e4c, Finish.Polymer, 0.4, 0.3, { middle });
  part(s, S.Harness, jersey, 0x3a3c33, Finish.Nylon, 0.86, 0.34, { middle });
  const badge = s.put(
    S.Card,
    point(jersey, [0, 1.265, 0.1672]),
    [0.182, 0.162, 1],
    0xffffff,
    17,
    jersey.b,
  );
  badge.data[11] = a.id;
  badge.shadow = false;
  marker(s, worldMarker, a.team);
  if (a.out)
    for (let i = first; i < s.items.length; i++)
      s.items[i].data.splice(20, 4, ...a.impact, 1 + a.team);
}
export function camera(a: Player, time: number, fov: number): Camera {
  const weight = clamp(a.speed / 3) * (1 - 0.7 * a.ads),
    cycle = a.stride;
  const breath = Math.sin(time * 2.15) * 0.002 * (2 - a.energy);
  const sway = rotate(turn(a.yaw), [
    Math.sin(cycle) * 0.012 * weight,
    breath +
      (-Math.cos(cycle * 2) * 0.014 + 0.002 * Math.sin(cycle * 4)) * weight +
      a.landing,
    0,
  ]);
  return {
    eye: add(a.head, sway),
    yaw: a.yaw,
    pitch: a.pitch + a.recoil * 0.0075,
    fov: fov - 11 * a.ads + 4 * a.sprint,
  };
}
function forearm(s: Scene, elbow: V, end: V, team: number) {
  const at = local(end, alongZ(elbow, end, [0, 0, -1]));
  part(s, S.Sleeve, at, 0x5a5a4a, Finish.Camo, 0.9, 0.45, { far: false });
  part(s, S.Gauntlet, at, 0x44433c, Finish.Glove, 0.86, 0.12, { far: false });
  part(s, S.Cuff, at, 0x1b1d1e, Finish.Polymer, 0.7, 0.1, { far: false });
  part(s, S.Piping, at, bands[team], Finish.Nylon, 0.7, 0.13, { far: false });
}
function arms(s: Scene, cam: Camera, a: Player, time: number, sway: V) {
  const run = a.sprint,
    aim = a.ads,
    walking = clamp(a.speed / 3.8) * (1 - 0.81 * aim);
  const wave = Math.sin(a.stride - 0.41) * walking,
    bounce = Math.cos(a.stride * 2 - 0.45) * walking;
  // The hands follow the aim and only half of what shakes the head.
  const [aimYaw, aimPitch] = cam.aim ?? [cam.yaw, cam.pitch];
  const cameraRig = local(
    cam.rest ? blend(cam.rest, cam.eye, 0.62) : cam.eye,
    turn(
      cam.yaw + (aimYaw - cam.yaw) * 0.8,
      cam.pitch + (aimPitch - cam.pitch) * 0.8,
      (cam.roll ?? 0) * 0.55,
    ),
  );
  const progress = a.reload > 0 ? 1 - a.reload / 1.75 : 0;
  const ease = (t: number, h: number) => smooth((progress - t) / h);
  const load = ease(0, 0.28) - ease(0.76, 0.24);
  const ungrip = ease(0.01, 0.145) - ease(0.82, 0.17);
  const raise = ease(0.18, 0.254) - ease(0.696, 0.18);
  const tilt = ease(0.245, 0.238) - ease(0.644, 0.121);
  const breath = Math.sin(time * 2.15 - 0.23) * 0.0035 * (2 - a.energy);
  const swayDown = clamp(a.v[1] * -0.005, -0.026, 0.026);
  // Arms reach out in a dive and pull the marker along while crawling.
  const leap = a.dive > 0 ? Math.sin(Math.PI * clamp(1 - a.dive / 0.95)) : 0;
  const haul = clamp(a.speed / 0.9) * a.prone * (1 - aim) * (1 - leap);
  const drag = Math.sin(a.stride * 1.5) * haul;
  const offset: V = [
    0.19 -
      0.099 * aim +
      0.013 * wave +
      run * 0.028 * wave +
      sway[0] -
      0.047 * load -
      0.05 * leap +
      0.022 * drag,
    -0.212 +
      0.139 * aim +
      breath +
      0.009 * bounce +
      0.014 * run * bounce +
      0.009 * a.recoil -
      run * 0.085 -
      load * 0.074 +
      sway[1] +
      swayDown +
      a.landing * 0.33 +
      0.05 * leap +
      0.012 * Math.abs(drag),
    -0.525 +
      0.048 * aim +
      0.041 * a.recoil +
      0.029 * run +
      0.007 * bounce -
      0.041 * load -
      0.09 * leap -
      0.03 * drag,
  ];
  const markerRig = compose(
    cameraRig,
    local(
      offset,
      turn(
        -0.314 +
          0.174 * aim -
          0.36 * run -
          0.112 * load +
          0.017 * wave +
          0.1 * leap +
          0.09 * drag,
        0.222 -
          0.108 * aim +
          0.055 * a.recoil -
          0.15 * run +
          0.021 * run * bounce -
          0.18 * load +
          0.008 * bounce,
        -0.305 -
          0.34 * aim -
          0.39 * run +
          0.73 * load +
          wave * 0.032 +
          0.4 * leap +
          0.13 * drag,
      ),
    ),
  );
  s.view = true;
  marker(s, markerRig, a.team);
  const right = compose(markerRig, rightHold);
  const rightElbow = point(cameraRig, [0.406, -0.406, -0.087]);
  forearm(s, rightElbow, point(right, wrist(1)), a.team);
  glove(s, right, S.HandRight);
  const hand = compose(markerRig, leftHold);
  const podMouth = point(markerRig, [0, 0.208, 0.003]);
  const down = point(cameraRig, [-0.274, -0.476, -0.36]);
  const podAxis = unit(
    rotate(cameraRig.b, [-0.89 + 0.42 * tilt, -0.55 + 1.43 * tilt, 0.13]),
  );
  const approach = add(
    podMouth,
    rotate(cameraRig.b, [
      -0.136 * (1 - tilt),
      0.032 + 0.061 * (1 - tilt),
      0.02,
    ]),
  );
  const mouth = blend(down, approach, raise);
  const hold = add(mouth, scale(podAxis, 0.126));
  const support = blend(hand.p, hold, ungrip);
  const elbow = point(cameraRig, [
    -0.308 - 0.155 * raise,
    -0.409 + 0.139 * raise,
    -0.113,
  ]);
  const handPose = mixPose(
    hand,
    local(
      support,
      alongZ(support, add(support, rotate(cameraRig.b, [0, 0.04, 1])), podAxis),
    ),
    [0, 0, 0],
    ungrip,
  );
  forearm(s, elbow, point(handPose, wrist(-1)), a.team);
  glove(s, handPose, ungrip > 0.5 ? S.HandOpen : S.HandLeft);
  if (progress > 0.14 && progress < 0.9) {
    const tip = add(mouth, scale(podAxis, 0.248));
    const axial = alongZ(mouth, tip, rotate(cameraRig.b, [0, 0, 1]));
    part(
      s,
      S.PodTube,
      local(mouth, axial),
      0x5b6058,
      Finish.Polymer,
      0.42,
      0.28,
      {
        far: false,
      },
    );
    if (progress > 0.44 && progress < 0.68)
      for (let i = 0; i < 9; i++) {
        const u = (progress * 21 + i * 0.213) % 1;
        s.put(
          S.Sphere,
          add(blend(mouth, podMouth, u * u), [
            Math.sin(i * 13) * 0.014,
            0,
            0.016 * Math.cos(i * 23),
          ]),
          [0.017, 0.017, 0.017],
          paint[a.team],
          13,
          identity,
          0.26,
          time,
          false,
        );
      }
  }
  s.view = false;
}
export class Visuals {
  decals = new Scene();
  spray = new Scene();
  private air: { p: V; v: V; r: number; grow: number; k: number; born: number; life: number }[] = [];
  private lens: { at: [number, number]; size: number; born: number; life: number }[] = [];
  private puff(p: V, now: number, r: number, k: number, life: number, v: V = [0, 0.12, 0], grow = 0.5) {
    this.air.push({ p: [...p], v, r, grow, k, born: now, life });
    if (this.air.length > 8) this.air.shift();
  }
  // Everything an event leaves in the air, whether or not it leaves paint.
  react(e: Event, m: Match) {
    const now = m.clock,
      a = e.player;
    const flat: V = [a.v[0] * 0.18, 0.16, a.v[2] * 0.18];
    if (e.kind === "step" && a.speed > 3.4)
      this.puff(add(a.p, [0, 0.07, 0]), now, 0.14, 0.05 + 0.035 * a.speed, 0.9, flat);
    if (e.kind === "land")
      for (const d of [-0.1, 0.45])
        this.puff(
          add(a.p, [a.v[0] * d * 0.3, 0.12, a.v[2] * d * 0.3]),
          now,
          0.3,
          0.75,
          1.6,
          flat,
          0.7,
        );
    if (e.kind === "fire") {
      const f = a.forward,
        side = direction(a.yaw + Math.PI / 2);
      this.puff(
        add(add(e.p, scale(f, 0.62)), add(scale(side, a.ads > 0.5 ? 0.02 : 0.1), [0, -0.05, 0])),
        now,
        0.035,
        -0.12,
        0.25,
        add(scale(f, 1.5), [0, 0.15, 0]),
        0.5,
      );
    }
    if (e.kind !== "hit") return;
    this.hit(e, now);
    const n = e.normal!;
    if (!e.target)
      this.puff(add(e.p, scale(n, 0.05)), now, 0.06, n[1] > 0.9 ? 0.32 : 0.07, 0.6, scale(n, 0.4), 0.3);
    // A ball that bursts near the face throws paint on the goggles.
    const h = m.hero,
      d = sub(e.p, h.head),
      away = len(d);
    if (h.out || a.team === h.team || away > 1.25 || dot(d, h.forward) < 0.1 * away) return;
    const n0 = 1 + Math.floor((1.25 - away) * 2.4);
    for (let i = 0; i < n0; i++)
      this.lens.push({
        at: [(Math.random() - 0.5) * 1.25, (Math.random() - 0.5) * 0.7],
        size: (0.05 + Math.random() ** 2 * 0.1) * (a.team ? -1 : 1),
        born: now,
        life: 5 + Math.random() * 4,
      });
    this.lens = this.lens.slice(-6);
  }
  hit(e: Event, now: number) {
    const n = e.normal!,
      c = paint[e.player.team];
    if (!e.target) {
      const mark = stain(
        this.decals,
        e.p,
        n,
        0.29 + Math.random() * 0.23,
        c,
        Math.random() * 99,
      );
      mark.data[20] = now;
    }
    for (let j = 0; j < 34; j++) {
      // Mostly mist, with a few heavy drops and scraps of shell.
      const r = 0.0025 + Math.random() ** 3 * 0.009;
      const push = 1 + 1.6 * Math.random();
      const v = add(scale(n, Math.random() * 2.4), [
        (Math.random() * 3 - 1.5) * push,
        (Math.random() * 3 - 0.5) * push,
        (Math.random() * 3 - 1.5) * push,
      ]);
      const o = this.spray.put(
        S.Sphere,
        e.p,
        [r, r, r * 1.9],
        c,
        13,
        basis(unit(v)),
        0.24,
        now,
        false,
      );
      o.data.splice(20, 3, ...v);
      o.r = 2;
    }
  }
  frame(m: Match, view: Player, cam: Camera, sway: V) {
    const dynamic = new Scene();
    const age = (o: { born: number; life: number }) => (m.clock - o.born) / o.life;
    this.air = this.air.filter((o) => age(o) < 1);
    this.lens = this.lens.filter((o) => age(o) < 1);
    cam.puffs = this.air.map((o) => {
      const t = m.clock - o.born,
        slow = (1 - Math.exp(-2.4 * t)) / 2.4;
      return {
        p: add(o.p, scale(o.v, slow)),
        r: o.r + o.grow * (1 - Math.exp(-2.2 * t)),
        k: o.k * (1 - age(o)) ** 1.6,
      };
    });
    // The paint thins, runs a little and is wiped away at last.
    cam.splats = view === m.hero
      ? this.lens.map((o) => [
          o.at[0],
          o.at[1] + 0.03 * age(o),
          o.size,
          Math.min(1, (1 - age(o)) * 3),
        ])
      : [];
    for (const a of m.players)
      if (a !== view && (!a.out || m.clock - a.outAt < 2.15))
        athlete(dynamic, a, m.clock);
    for (const a of m.balls)
      dynamic.put(
        S.Sphere,
        a.p,
        [0.035, 0.035, 0.035],
        paint[a.owner.team],
        13,
        identity,
        0.2,
        m.clock,
        false,
      );
    this.spray.items = this.spray.items.filter(
      (i) => m.clock - i.data[11] < 0.42,
    );
    // Drawn last so that the other athletes keep their order from frame to frame.
    const own = dynamic.items.length;
    if (!view.out) athlete(dynamic, view, m.clock);
    for (const item of dynamic.items.slice(own)) item.ghost = true;
    if (!view.out) arms(dynamic, cam, view, m.clock, sway);
    return [this.decals, this.spray, dynamic];
  }
}
