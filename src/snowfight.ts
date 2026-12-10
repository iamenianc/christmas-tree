import * as THREE from 'three';
import { surfaceY } from './planet';

/**
 * A boy and a snowman having a snowball fight on the open slope behind-left of
 * the tree, opposite the gingerbread house. One seamless 60 s loop: every pose,
 * trajectory and particle is a pure function of the cycle time, and all
 * oscillators complete whole cycles per loop, so t=60 matches t=0 exactly.
 */

export interface SnowFight {
  group: THREE.Group;
  update(elapsed: number): void;
  /** Debug scrub hook (perf-gated in main): pins the cycle time. */
  debugSetTime(t: number | null): void;
}

const LOOP = 60;

// ---- action zone: behind-left of the tree, opposite the house -------------
// outside the sheep roam radius (11.6), inside the pine ring (22), clear of
// the dog ring (5.2) and the gift clusters (3.8)
const BOY_X = -16.2;
const BOY_Z = -5.6;
const SNOW_X = -13.5;
const SNOW_Z = -7.0;

const BASE_R = 0.85; // snowman body sphere
const HEAD_R = 0.45; // snowman head sphere

// timeline anchors (seconds within the 60 s cycle)
const REL1 = 6.0;
const REL2 = 13.4;
const REL3 = 22.0;
const HIT_MISS = 8.0;
const HIT_BASE = 14.0;
const HIT_HEAD = 22.0;
const FALL_END = 28.0;

type Key = [number, number];
const ease = (t: number): number => t * t * (3 - 2 * t);

/** Smoothstep-interpolated keyframe track; clamped outside the range. */
function track(t: number, ks: Key[]): number {
  const first = ks[0]!;
  if (t <= first[0]) return first[1];
  const last = ks[ks.length - 1]!;
  if (t >= last[0]) return last[1];
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i]!;
    const b = ks[i + 1]!;
    if (t >= a[0] && t <= b[0]) {
      const u = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * ease(u);
    }
  }
  return last[1];
}

const lam = (color: number): THREE.MeshLambertMaterial =>
  new THREE.MeshLambertMaterial({ color });

export function createSnowFight(): SnowFight {
  const group = new THREE.Group();

  const matSkin = lam(0xeebf98);
  const matJacket = lam(0xcf3f36);
  const matHat = lam(0xe0a33e);
  const matScarf = lam(0xf2e7d5);
  const matPants = lam(0x3f4a63);
  const matBoot = lam(0x4a3b32);
  const matSnowBody = lam(0xf4f8fc);
  const matCoal = lam(0x26262b);
  const matStick = lam(0x7d5a3a);
  const matCarrot = lam(0xe8722a);
  const matBall = lam(0xffffff);

  // ---------------- boy ----------------
  const boyRoot = new THREE.Group();
  const boyYaw = Math.atan2(SNOW_X - BOY_X, SNOW_Z - BOY_Z);
  boyRoot.position.set(BOY_X, surfaceY(BOY_X, BOY_Z), BOY_Z);
  boyRoot.rotation.y = boyYaw;
  group.add(boyRoot);

  const hips = new THREE.Group();
  hips.position.y = 0.52;
  boyRoot.add(hips);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.34, 4, 10), matJacket);
  torso.position.y = 0.24;
  hips.add(torso);
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.055, 6, 12), matScarf);
  scarf.position.y = 0.47;
  scarf.rotation.x = Math.PI / 2;
  hips.add(scarf);

  const headG = new THREE.Group();
  headG.position.y = 0.62;
  hips.add(headG);
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 10), matSkin);
  headG.add(headMesh);
  const eyeGeo = new THREE.SphereGeometry(0.02, 6, 6);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, matCoal);
    eye.position.set(side * 0.055, 0.03, 0.135);
    headG.add(eye);
  }
  const hat = new THREE.Mesh(
    new THREE.SphereGeometry(0.175, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
    matHat,
  );
  hat.position.y = 0.03;
  headG.add(hat);
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), matScarf);
  pom.position.y = 0.22;
  headG.add(pom);

  const makeArm = (side: number): THREE.Group => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.23, 0.42, 0.03);
    const limb = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.3, 4, 8), matJacket);
    limb.position.y = -0.19;
    shoulder.add(limb);
    const mitt = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), matScarf);
    mitt.position.y = -0.4;
    shoulder.add(mitt);
    hips.add(shoulder);
    return shoulder;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);
  // snowball resting in the right mitt
  const heldBall = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), matBall);
  heldBall.position.y = -0.44;
  armR.add(heldBall);

  const makeLeg = (side: number): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.1, 0.02, 0);
    const limb = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.26, 4, 8), matPants);
    limb.position.y = -0.18;
    hip.add(limb);
    const boot = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), matBoot);
    boot.position.set(0, -0.36, 0.03);
    boot.scale.set(1, 0.75, 1.35);
    hip.add(boot);
    hips.add(hip);
    return hip;
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  // ---------------- snowman ----------------
  const snowRoot = new THREE.Group();
  const snowYaw = Math.atan2(BOY_X - SNOW_X, BOY_Z - SNOW_Z);
  snowRoot.position.set(SNOW_X, surfaceY(SNOW_X, SNOW_Z), SNOW_Z);
  snowRoot.rotation.y = snowYaw;
  group.add(snowRoot);

  // pivot at the contact point so leaning tips over the snow, not the centre
  const baseGroup = new THREE.Group();
  baseGroup.position.y = BASE_R * 0.9;
  snowRoot.add(baseGroup);
  const baseMesh = new THREE.Mesh(new THREE.SphereGeometry(BASE_R, 16, 12), matSnowBody);
  baseMesh.position.y = BASE_R * 0.1;
  baseGroup.add(baseMesh);

  const makeStick = (side: number): THREE.Group => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * BASE_R * 0.95, BASE_R * 0.55, 0);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.1, 6), matStick);
    stick.position.y = 0.5;
    shoulder.add(stick);
    const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.34, 5), matStick);
    twig.position.set(side * 0.12, 0.82, 0);
    twig.rotation.z = side * -0.7;
    shoulder.add(twig);
    baseGroup.add(shoulder);
    return shoulder;
  };
  const stickL = makeStick(-1);
  const stickR = makeStick(1);

  // head lives at fight level so detach/carry/reattach is one authored track
  const snHead = new THREE.Group();
  group.add(snHead);
  const snHeadMesh = new THREE.Mesh(new THREE.SphereGeometry(HEAD_R, 16, 12), matSnowBody);
  snHead.add(snHeadMesh);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), matCoal);
    eye.position.set(side * 0.14, 0.1, HEAD_R * 0.86);
    snHead.add(eye);
  }
  for (let i = 0; i < 5; i++) {
    const a = -0.55 + (i / 4) * 1.1;
    const coal = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), matCoal);
    coal.position.set(Math.sin(a) * 0.2, -0.1 - Math.cos(a) * 0.06, HEAD_R * 0.9);
    snHead.add(coal);
  }
  const carrot = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.34, 7), matCarrot);
  carrot.position.set(0, 0.0, HEAD_R + 0.14);
  carrot.rotation.x = Math.PI / 2;
  snHead.add(carrot);

  // seated head transform in fight-local space (incl. snowman yaw)
  const seatLocal = new THREE.Vector3(
    SNOW_X + Math.sin(snowYaw) * 0,
    snowRoot.position.y + BASE_R * 0.9 + BASE_R * 0.78 + HEAD_R * 0.62,
    SNOW_Z,
  );
  const dirToBoy = new THREE.Vector3(BOY_X - SNOW_X, 0, BOY_Z - SNOW_Z).normalize();
  const perp = new THREE.Vector3(-dirToBoy.z, 0, dirToBoy.x);
  // resting spot hugging the base so the stick arms can actually grip it
  const restPos = new THREE.Vector3(
    SNOW_X + dirToBoy.x * 1.45 + perp.x * 0.5,
    0,
    SNOW_Z + dirToBoy.z * 1.45 + perp.z * 0.5,
  );
  restPos.y = surfaceY(restPos.x, restPos.z) + HEAD_R * 0.78;

  // contact-shadow blob keeps the fallen head readable against white snow
  const headShadow = new THREE.Mesh(
    new THREE.CircleGeometry(HEAD_R * 1.6, 16),
    new THREE.MeshBasicMaterial({
      color: 0x0a1226,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    }),
  );
  headShadow.rotation.x = -Math.PI / 2;
  headShadow.visible = false;
  group.add(headShadow);

  // deterministic pre-simulation of the knocked-off head flight (22 -> 28 s),
  // stored as a lookup table so playback stays a pure function of cycle time
  const fallSamples: Array<{ t: number; p: THREE.Vector3; rx: number; rz: number }> = [];
  {
    const p = seatLocal.clone();
    // knocked sideways-forward off the seat, not straight back at the tree
    const v = dirToBoy.clone().multiplyScalar(1.1).addScaledVector(perp, -1.5);
    v.y = 2.4;
    let rx = 0;
    let rz = 0;
    let bounces = 0;
    const dt = 1 / 60;
    for (let t = HIT_HEAD; t <= FALL_END + 1e-6; t += dt) {
      fallSamples.push({ t, p: p.clone(), rx, rz });
      if (t < FALL_END) {
        v.y -= 7.2 * dt;
        p.addScaledVector(v, dt);
        // tumbling slows as the head settles into its roll
        const spin = bounces >= 2 ? Math.max(0, 1 - (t - (FALL_END - 1.6)) / 1.0) : 1;
        rx -= 1.7 * dt * spin;
        rz += 1.1 * dt * spin;
        const floor = surfaceY(p.x, p.z) + HEAD_R * 0.78;
        if (p.y < floor && bounces < 2) {
          p.y = floor;
          v.y = -v.y * 0.42;
          v.x *= 0.72;
          v.z *= 0.72;
          bounces++;
        }
        // after the last bounce, roll toward the resting spot
        if (bounces >= 2) {
          const k = Math.min(1, (t - (FALL_END - 1.6)) / 1.6);
          p.x += (restPos.x - p.x) * Math.min(1, dt * 3 * k);
          p.z += (restPos.z - p.z) * Math.min(1, dt * 3 * k);
          p.y = Math.max(p.y, surfaceY(p.x, p.z) + HEAD_R * 0.86);
        }
      }
    }
    const last = fallSamples[fallSamples.length - 1]!;
    last.p.copy(restPos);
  }
  const finalFallRot = fallSamples[fallSamples.length - 1]!;
  const sampleFall = (t: number): { p: THREE.Vector3; rx: number; rz: number } => {
    if (fallSamples.length === 0) return { p: seatLocal.clone(), rx: 0, rz: 0 };
    if (t <= fallSamples[0]!.t) return fallSamples[0]!;
    const last = fallSamples[fallSamples.length - 1]!;
    if (t >= last.t) return last;
    let i = 0;
    while (i < fallSamples.length - 2 && fallSamples[i + 1]!.t < t) i++;
    const a = fallSamples[i]!;
    const b = fallSamples[i + 1]!;
    const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
    return {
      p: a.p.clone().lerp(b.p, u),
      rx: a.rx + (b.rx - a.rx) * u,
      rz: a.rz + (b.rz - a.rz) * u,
    };
  };

  // ---------------- snowballs and impact puffs ----------------
  const balls: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), matBall);
    b.visible = false;
    group.add(b);
    balls.push(b);
  }
  const puffGroups: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const pg = new THREE.Group();
    for (let j = 0; j < 6; j++) {
      const bit = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), matBall);
      pg.add(bit);
    }
    pg.visible = false;
    group.add(pg);
    puffGroups.push(pg);
  }

  // launch points captured once from the rig pose at each release moment
  const launches = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ];
  let launchesReady = false;
  const captureLaunches = (): void => {
    const hand = new THREE.Object3D();
    armR.add(hand);
    hand.position.y = -0.44;
    const rels = [REL1, REL2, REL3];
    for (let i = 0; i < rels.length; i++) {
      boyJoints(rels[i]!);
      boyRoot.updateMatrixWorld(true);
      const wp = new THREE.Vector3();
      hand.getWorldPosition(wp);
      group.worldToLocal(wp);
      launches[i]!.copy(wp);
    }
    armR.remove(hand);
    boyJoints(0);
    launchesReady = true;
  };

  const ballTargets = [
    new THREE.Vector3(BOY_X - 2.6, 0, BOY_Z - 4.6), // miss wide
    new THREE.Vector3(SNOW_X, 0, SNOW_Z).addScaledVector(dirToBoy, BASE_R * 0.7), // base
    seatLocal.clone(), // head
  ];
  for (const tg of ballTargets) tg.y = surfaceY(tg.x, tg.z) + 0.1;
  ballTargets[1]!.y = snowRoot.position.y + BASE_R * 0.55;
  ballTargets[2]!.copy(seatLocal);
  const arcH = [0.9, 1.15, 1.35];

  const tmpV = new THREE.Vector3();

  // ---------------- pose application ----------------
  const boyJoints = (tau: number): void => {
    const crouch = track(tau, [
      [0, 0], [10, 0], [11.2, 0.5], [12.6, 0.5], [13.2, 0],
      [18.6, 0], [19.6, 0.55], [21.4, 0.55], [22, 0],
      [54.5, 0], [55.6, 0.45], [58.6, 0.45], [60, 0],
    ]);
    const pitch = track(tau, [
      [0, 0.04], [4.2, 0.04], [5.5, -0.26], [6.1, 0.34], [7.6, 0.04],
      [12.2, 0.04], [13.1, -0.3], [13.7, 0.4], [15.2, 0.04],
      [19.8, 0.04], [21.5, -0.44], [22.2, 0.5], [23.6, 0.14], [26.5, 0.04],
      [54.5, 0.04], [55.6, 0.3], [58.6, 0.3], [60, 0.04],
    ]);
    hips.position.y = 0.52 - crouch * 0.16;
    hips.rotation.x = pitch;
    headG.rotation.x = -pitch * 0.5 + track(tau, [[28, 0], [30, 0.25], [48, 0.25], [50, 0]]);
    headG.rotation.y = track(tau, [[0, 0.1], [54, 0.1], [56, 0.3], [58.5, 0.15], [60, 0.1]]);

    // throwing arm: wind back, whip, recover; balance arm counters
    const armRTrack = track(tau, [
      [0, -0.5], [4.2, -0.5], [5.6, -1.75], [6.05, 0.85], [7.4, -0.35],
      [12.4, -0.35], [13.2, -1.8], [13.65, 0.9], [15.0, -0.3],
      [20.6, -0.3], [21.6, -2.0], [22.25, 1.0], [23.8, -0.2],
      [54.5, -0.2], [55.6, -0.9], [58.6, -0.9], [60, -0.5],
    ]);
    armR.rotation.x = armRTrack;
    armR.rotation.z = track(tau, [[0, -0.25], [5.6, -0.5], [6.1, 0.2], [8, -0.25], [60, -0.25]]);
    armL.rotation.x = track(tau, [
      [0, -0.2], [4.2, -0.2], [5.6, 0.5], [6.1, -0.5], [8, -0.2],
      [12.4, -0.2], [13.2, 0.55], [13.7, -0.5], [15.2, -0.2],
      [20.6, -0.2], [21.6, 0.6], [22.3, -0.5], [24, -0.2], [60, -0.2],
    ]);
    legL.rotation.x = crouch * 0.35;
    legR.rotation.x = -crouch * 0.2;

    // held ball: visible whenever packed, gone at each release
    const heldVisible =
      (tau < REL1) ||
      (tau > 11.6 && tau < REL2) ||
      (tau > 20.4 && tau < REL3) ||
      tau > 56.6;
    heldBall.visible = heldVisible;
  };

  function applyPose(tau: number): void {
    boyJoints(tau);

    // -- snowman --
    const sway = Math.sin((tau / LOOP) * Math.PI * 4) * 0.03; // 2 whole cycles
    const breathe = Math.sin((tau / LOOP) * Math.PI * 6) * 0.012;
    const wobble2 =
      tau > HIT_BASE ? Math.exp(-(tau - HIT_BASE) * 2.2) * Math.sin((tau - HIT_BASE) * 14) * 0.05 : 0;
    const shiver3 =
      tau > HIT_HEAD && tau < HIT_HEAD + 1 ? Math.exp(-(tau - HIT_HEAD) * 3) * Math.sin((tau - HIT_HEAD) * 16) * 0.03 : 0;
    const lean = track(tau, [
      [0, 0], [31, 0], [34, 0.16], [37, 0.34], [40, 0.4],
      [46, 0.22], [48.5, 0.06], [50, 0], [60, 0],
    ]);
    baseGroup.rotation.x = lean + wobble2 + shiver3;
    baseGroup.rotation.z = sway + breathe;
    baseGroup.position.y = BASE_R * 0.9 - Math.abs(wobble2) * 0.2;

    const reach = track(tau, [
      [0, 0], [35, 0], [38.5, 1], [40, 1],
      [46, 1], [48.5, 0], [60, 0],
    ]);
    const pat =
      tau > 49.5 && tau < 53.5
        ? Math.sin((tau - 49.5) * 9) * 0.5 * Math.min(1, (53.5 - tau) / 1.2)
        : 0;
    const wiggle =
      tau > 53.5 && tau < 55.5
        ? Math.sin((tau - 53.5) * 12) * 0.05 * Math.min(1, (55.5 - tau) / 1.0)
        : 0;
    baseGroup.rotation.z += wiggle;
    const armRestZ = 1.15;
    const reachZ = 1.3;
    stickL.rotation.z = armRestZ + reach * (reachZ - armRestZ) + pat * 0.12 + sway * 2;
    stickR.rotation.z = -armRestZ - reach * (reachZ - armRestZ) - pat * 0.12 + sway * 2;
    // reach down and forward over the fallen head
    stickL.rotation.x = reach * 0.9;
    stickR.rotation.x = reach * 0.9;

    // -- head: seated -> knocked off -> carried -> re-seated --
    let hp: THREE.Vector3;
    let hrx = 0;
    let hrz = 0;
    let hry = snowYaw;
    if (tau < HIT_HEAD) {
      hp = seatLocal.clone();
      hp.y += breathe * 0.4;
    } else if (tau < FALL_END) {
      const f = sampleFall(tau);
      hp = f.p;
      // start turning the face to camera while still rolling, so the settle
      // into the comedic pause never shows a blank white ball
      const kb = ease(Math.min(1, Math.max(0, (tau - (FALL_END - 1.5)) / 1.5)));
      hrx = f.rx + (-1.05 - f.rx) * kb;
      hrz = f.rz + (0.12 - f.rz) * kb;
      const camYawB = Math.atan2(8.0 - hp.x, 10.8 - hp.z);
      hry = snowYaw + (camYawB - snowYaw) * kb;
    } else if (tau < 40) {
      hp = restPos.clone();
      // lie on its back, face tilted to the default camera: coal eyes, smile
      // and carrot stay visible instead of vanishing white-on-white
      const k = ease(Math.min(1, Math.max(0, (tau - (FALL_END - 1.5)) / 1.5)));
      hrx = finalFallRot.rx + (-1.05 - finalFallRot.rx) * k;
      hrz = finalFallRot.rz + (0.12 - finalFallRot.rz) * k;
      const camYaw = Math.atan2(8.0 - hp.x, 10.8 - hp.z);
      hry = snowYaw + (camYaw - snowYaw) * k;
    } else if (tau < 48) {
      // carried: rest -> arc over the gap -> seat
      const u = ease((tau - 40) / 8);
      hp = restPos
        .clone()
        .lerp(seatLocal, u)
        .add(tmpV.set(0, Math.sin(u * Math.PI) * 1.15, 0));
      hrx = -1.05 * (1 - u);
      hrz = 0;
      hry = snowYaw;
    } else {
      hp = seatLocal.clone();
      const settle = Math.exp(-(tau - 48) * 2.5);
      hrx = Math.sin((tau - 48) * 10) * 0.06 * settle;
      hrz = Math.sin((tau - 48) * 8) * 0.05 * settle;
    }
    snHead.position.copy(hp);
    snHead.rotation.set(hrx, hry, hrz);
    // ground shadow tracks the detached head, fading once it is re-seated
    const shadowOn = tau >= HIT_HEAD && tau < 47;
    headShadow.visible = shadowOn;
    if (shadowOn) {
      headShadow.position.set(
        hp.x,
        surfaceY(hp.x, hp.z) + 0.05,
        hp.z,
      );
      const lift = Math.max(0, hp.y - surfaceY(hp.x, hp.z) - HEAD_R);
      headShadow.scale.setScalar(Math.max(0.5, 1 - lift * 0.25));
    }
    // straighten the carrot with a little nosy wiggle while the snowman pats
    carrot.rotation.y = track(tau, [[49.5, 0], [51, 0.25], [52.5, -0.1], [53.5, 0], [60, 0]]);

    // -- snowball flights and puffs --
    const flights: Array<[number, number, number]> = [
      [REL1, HIT_MISS, 0],
      [REL2, HIT_BASE, 1],
      [REL3, HIT_HEAD, 2],
    ];
    for (let i = 0; i < flights.length; i++) {
      const [rel, hit, idx] = flights[i]!;
      const ball = balls[idx]!;
      const puff = puffGroups[idx]!;
      if (tau >= rel && tau < hit) {
        const u = (tau - rel) / (hit - rel);
        const a = launches[idx]!;
        const b = ballTargets[idx]!;
        tmpV.lerpVectors(a, b, u);
        tmpV.y += Math.sin(u * Math.PI) * arcH[idx]!;
        ball.position.copy(tmpV);
        ball.visible = true;
        puff.visible = false;
      } else {
        ball.visible = false;
        const pu = (tau - hit) / 0.55;
        if (pu >= 0 && pu < 1) {
          const origin = ballTargets[idx]!;
          puff.visible = true;
          puff.children.forEach((bit, j) => {
            const ang = (j / 6) * Math.PI * 2;
            const d = 0.1 + pu * 0.34;
            bit.position.set(
              origin.x + Math.cos(ang) * d,
              origin.y + 0.08 + pu * 0.22,
              origin.z + Math.sin(ang) * d,
            );
            bit.scale.setScalar(Math.max(0.05, 1 - pu));
          });
          (puff.children[0] as THREE.Mesh).material = matBall;
        } else {
          puff.visible = false;
        }
      }
    }
  }

  let debugT: number | null = null;
  const update = (elapsed: number): void => {
    if (!launchesReady) captureLaunches();
    const tau = debugT !== null ? debugT : ((elapsed % LOOP) + LOOP) % LOOP;
    applyPose(tau);
  };

  // settle the loop start before the first frame
  applyPose(0);

  return {
    group,
    update,
    debugSetTime: (t) => {
      debugT = t;
    },
  };
}