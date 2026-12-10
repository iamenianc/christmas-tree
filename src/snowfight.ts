import * as THREE from 'three';
import { surfaceY } from './planet';

/**
 * A boy and a snowman having a snowball fight on the open slope behind-left of
 * the tree, opposite the gingerbread house. One seamless 50 s loop: every pose,
 * trajectory and particle is a pure function of the cycle time, and all
 * oscillators complete whole cycles per loop, so t=50 matches t=0 exactly.
 * Four volleys per loop — every throw strikes the head; it takes three
 * rattling hits and comes off on the fourth.
 */

export interface SnowFight {
  group: THREE.Group;
  update(elapsed: number): void;
  /** Debug scrub hook (perf-gated in main): pins the cycle time. */
  debugSetTime(t: number | null): void;
}

const LOOP = 50;

// ---- action zone: behind-left of the tree, opposite the house -------------
// outside the sheep roam radius (11.6), inside the pine ring (22), clear of
// the dog ring (5.2) and the gift clusters (3.8). The snowman holds his spot
// and the pile keeps its landscape-validated world position (anchored off the
// ORIGINAL mark so moving the boy never drags the pile); the boy throws from
// the MIDPOINT of snowman <-> pile — 5.12 m each way, >= 3.2 m clearance to
// the nearest rock/pine incl. along the whole throw corridor (checked against
// the real seeded geometry).
const SNOW_X = -13.5;
const SNOW_Z = -7.0;
const ANCHOR_X = -16.2; // original throwing mark; anchors the pile only
const ANCHOR_Z = -5.6;
const PILE_DIST = 7.2;
const _adx = ANCHOR_X - SNOW_X;
const _adz = ANCHOR_Z - SNOW_Z;
const _adl = Math.hypot(_adx, _adz);
const PILE_X = ANCHOR_X + (_adx / _adl) * PILE_DIST;
const PILE_Z = ANCHOR_Z + (_adz / _adl) * PILE_DIST;
const BOY_X = (SNOW_X + PILE_X) / 2;
const BOY_Z = (SNOW_Z + PILE_Z) / 2;

const BASE_R = 0.85; // snowman body sphere
const HEAD_R = 0.45; // snowman head sphere

// timeline anchors (seconds within the 50 s cycle). Four volleys per loop on
// a 6.4 s cadence: every throw strikes the head; it survives three rattling
// hits and comes off on the fourth (HIT_HEAD), which triggers the whole
// fetch-and-reseat drama. Trips are 3.4 s (the sprint covers the shorter
// midpoint->pile lane), and the post-drama cooldown runs straight into the
// wrap — no dead waiting beats left.
const REL1 = 5.2;
const REL2 = 11.6;
const REL3 = 18.0;
const REL4 = 24.4;
const HIT1 = REL1 + 0.8; // ball flight is 0.8 s for every volley
const HIT2 = REL2 + 0.8;
const HIT3 = REL3 + 0.8;
const HIT_HEAD = REL4 + 0.8; // the fourth hit — this one detaches
const FALL_END = HIT_HEAD + 5.2; // keeps the tuned 5.2 s content airtime
const JOLT_HITS = [HIT1, HIT2, HIT3];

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

/**
 * The snowman's performance runs at 3x speed: his content clock advances with
 * real time until the knock-off (HIT_HEAD), then triples until the performance
 * content ends (61.5 s of content = 39.7 s real), then drifts on dormant.
 * Value-continuous at both joins; the idle sway/breathe oscillators live on
 * real time at 3x frequency instead, so nothing pops at the handovers.
 */
const PERF_CONTENT_END = 61.5;
const snowClock = (tau: number): number => {
  if (tau <= HIT_HEAD) return tau;
  const realEnd = HIT_HEAD + (PERF_CONTENT_END - HIT_HEAD) / 3;
  if (tau <= realEnd) return HIT_HEAD + (tau - HIT_HEAD) * 3;
  return PERF_CONTENT_END + (tau - realEnd);
};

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

  // --- boy rig: pelvis -> waist -> chest -> neck spine chain, two-segment
  // arms (shoulder + elbow) and legs (hip + knee), so crouches fold at the
  // knees, throws coil through the torso, and nothing hinges as one slab ---
  const boyRoot2Name = 'boy_root';
  boyRoot.name = boyRoot2Name;
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.5;
  boyRoot.add(pelvis);

  const pelvisMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.09, 4, 10), matPants);
  pelvisMesh.position.y = 0.01;
  pelvis.add(pelvisMesh);

  const makeLeg = (side: number): { hip: THREE.Group; knee: THREE.Group; boot: THREE.Mesh } => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.085, -0.05, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.13, 4, 8), matPants);
    thigh.position.y = -0.11;
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.y = -0.22;
    knee.name = side < 0 ? 'boy_kneeL' : 'boy_kneeR';
    const kneeBall = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), matPants);
    knee.add(kneeBall);
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.11, 4, 8), matPants);
    shin.position.y = -0.1;
    knee.add(shin);
    const boot = new THREE.Mesh(new THREE.SphereGeometry(0.072, 8, 6), matBoot);
    boot.position.set(0, -0.193, 0.012);
    boot.scale.set(0.95, 0.6, 1.5);
    boot.name = side < 0 ? 'boy_bootL' : 'boy_bootR';
    knee.add(boot);
    hip.add(knee);
    pelvis.add(hip);
    return { hip, knee, boot };
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  const waist = new THREE.Group();
  waist.position.y = 0.07;
  waist.name = 'boy_waist';
  pelvis.add(waist);
  const lowerTorso = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.09, 4, 10), matJacket);
  lowerTorso.position.y = 0.085;
  waist.add(lowerTorso);

  const chest = new THREE.Group();
  chest.position.y = 0.2;
  chest.name = 'boy_chest';
  waist.add(chest);
  const chestMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.165, 0.11, 4, 10), matJacket);
  chestMesh.position.y = 0.095;
  chest.add(chestMesh);
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.052, 6, 12), matScarf);
  scarf.position.y = 0.185;
  scarf.rotation.x = Math.PI / 2;
  chest.add(scarf);

  const makeArm = (side: number): { shoulder: THREE.Group; elbow: THREE.Group; hand: THREE.Group } => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.205, 0.155, 0.015);
    shoulder.name = side < 0 ? 'boy_shoulderL' : 'boy_shoulderR';
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 6), matJacket);
    shoulder.add(cap);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.12, 4, 8), matJacket);
    upper.position.y = -0.105;
    shoulder.add(upper);
    const elbow = new THREE.Group();
    elbow.position.y = -0.215;
    elbow.name = side < 0 ? 'boy_elbowL' : 'boy_elbowR';
    const elbowBall = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), matJacket);
    elbow.add(elbowBall);
    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.1, 4, 8), matJacket);
    fore.position.y = -0.09;
    elbow.add(fore);
    const hand = new THREE.Group();
    hand.position.y = -0.175;
    hand.name = side < 0 ? 'boy_handL' : 'boy_handR';
    const mitt = new THREE.Mesh(new THREE.SphereGeometry(0.072, 8, 6), matScarf);
    hand.add(mitt);
    elbow.add(hand);
    shoulder.add(elbow);
    chest.add(shoulder);
    return { shoulder, elbow, hand };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);
  // snowball resting in the right mitt
  const heldBall = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), matBall);
  heldBall.position.set(0, -0.02, 0.03);
  armR.hand.add(heldBall);

  const neck = new THREE.Group();
  neck.position.y = 0.235;
  neck.name = 'boy_neck';
  chest.add(neck);
  const headG = new THREE.Group();
  headG.position.y = 0.115;
  headG.name = 'boy_head';
  neck.add(headG);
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

  // ---------------- reload pile ----------------
  // loose snow a hard sprint behind the boy's stance, out at the pine line;
  // he sprints here to repack between volleys instead of balls materialising
  const backDir = new THREE.Vector3(BOY_X - SNOW_X, 0, BOY_Z - SNOW_Z).normalize();
  // PILE_X/PILE_Z are module constants anchored to the validated world spot
  // stopping point at the near rim of the mound so boots stay clear of it
  const SCOOP_X = PILE_X - backDir.x * 0.55;
  const SCOOP_Z = PILE_Z - backDir.z * 0.55;
  // yaw offset that turns the boy toward (and back from) the pile mid-dash
  const pileYawDelta = (() => {
    const py = Math.atan2(SCOOP_X - BOY_X, SCOOP_Z - BOY_Z);
    let d = py - boyYaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  })();

  const snowPile = new THREE.Group();
  snowPile.position.set(PILE_X, surfaceY(PILE_X, PILE_Z), PILE_Z);
  const pileMound = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), matSnowBody);
  pileMound.scale.set(1.15, 0.5, 1);
  pileMound.position.y = 0.05;
  snowPile.add(pileMound);
  const pileLump = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 8), matSnowBody);
  pileLump.scale.set(1, 0.62, 1);
  pileLump.position.set(-backDir.x * 0.32, 0.12, -backDir.z * 0.32);
  snowPile.add(pileLump);
  group.add(snowPile);

  // (legs are built with the boy rig above so the whole skeleton lives in one
  // place — hip -> knee -> boot chains parented to the pelvis)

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

  // three coal buttons down the belly, parented to the torso so they lean
  // and sway with it; sunk ~0.03 into the sphere so they read as studs
  for (const h of [0.34, 0.02, -0.3]) {
    const u = new THREE.Vector3(0, h, Math.sqrt(BASE_R * BASE_R - h * h)).normalize();
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), matCoal);
    btn.position.copy(u).multiplyScalar(BASE_R - 0.035);
    btn.position.y += BASE_R * 0.1; // torso centre sits a touch above the pivot
    baseGroup.add(btn);
  }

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
  snHead.name = 'sn_head';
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

  // seated head transform in fight-local space (incl. snowman yaw). The body
  // sphere's apex sits at BASE_R*2.0 above the ground contact; lifting the head
  // centre HEAD_R*0.62 above that leaves only a shallow dish of overlap
  // instead of swallowing half the head
  const seatLocal = new THREE.Vector3(
    SNOW_X + Math.sin(snowYaw) * 0,
    snowRoot.position.y + BASE_R * 2.0 + HEAD_R * 0.62,
    SNOW_Z,
  );
  const dirToBoy = new THREE.Vector3(BOY_X - SNOW_X, 0, BOY_Z - SNOW_Z).normalize();
  const perp = new THREE.Vector3(-dirToBoy.z, 0, dirToBoy.x);
  // direction a struck head gets nudged: away from the incoming thrower
  const knockDir = dirToBoy.clone().negate();
  // resting spot BEHIND the snowman: the body must twist around to fetch it
  const restPos = new THREE.Vector3(
    SNOW_X - dirToBoy.x * 1.45 + perp.x * 0.5,
    0,
    SNOW_Z - dirToBoy.z * 1.45 + perp.z * 0.5,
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
    // struck head-on by the incoming snowball: knocked UP and BACKWARD, away
    // from the thrower, with a sideways slice and enough pop to read as a hit
    const v = dirToBoy.clone().multiplyScalar(-1.15).addScaledVector(perp, -1.1);
    v.y = 2.8;
    let rx = 0;
    let rz = 0;
    let bounces = 0;
    let settledT: number | null = null; // when the head stopped bouncing
    const dt = 1 / 60;
    for (let t = HIT_HEAD; t <= FALL_END + 1e-6; t += dt) {
      fallSamples.push({ t, p: p.clone(), rx, rz });
      if (t < FALL_END) {
        v.y -= 7.2 * dt;
        p.addScaledVector(v, dt);
        const floor = surfaceY(p.x, p.z) + HEAD_R * 0.78;
        if (p.y < floor) {
          p.y = floor;
          if (bounces < 2) {
            v.y = -v.y * 0.42;
            v.x *= 0.72;
            v.z *= 0.72;
            bounces++;
          } else {
            // settled: stop bouncing, bleed off horizontal speed
            if (settledT === null) settledT = t;
            v.y = 0;
            v.x *= 0.9;
            v.z *= 0.9;
          }
        }
        // tumbling slows once the head is settled, not mid-air
        const spin = settledT !== null ? Math.max(0, 1 - (t - settledT) / 1.2) : 1;
        rx -= 1.7 * dt * spin;
        rz += 1.1 * dt * spin;
        // settled heads roll gently toward the resting spot beside the base
        if (settledT !== null) {
          const k = Math.min(1, (t - settledT) / 2.2);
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
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), matBall);
    b.visible = false;
    b.name = `snowball_${i}`;
    group.add(b);
    balls.push(b);
  }
  const puffGroups: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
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
    new THREE.Vector3(),
  ];
  let launchesReady = false;
  const captureLaunches = (): void => {
    const rels = [REL1, REL2, REL3, REL4];
    for (let i = 0; i < rels.length; i++) {
      boyJoints(rels[i]!);
      boyRoot.updateMatrixWorld(true);
      const wp = new THREE.Vector3();
      // the ball leaves from wherever the mitt actually is at the release instant
      heldBall.getWorldPosition(wp);
      group.worldToLocal(wp);
      launches[i]!.copy(wp);
    }
    boyJoints(0);
    launchesReady = true;
  };

  // Never misses: every volley aims dead-centre at the head. Three rattling
  // hits, and the fourth takes it off.
  const ballTargets = [seatLocal, seatLocal, seatLocal, seatLocal].map((v) =>
    v.clone(),
  );
  // Hard, flat pitches: a barely-there rise over the ~3.4 m corridor. The old
  // 0.9-1.35 sine humps lobbed the balls on obvious parabolas.
  const arcH = [0.16, 0.2, 0.24, 0.3];

  const tmpV = new THREE.Vector3();

  // scratch for the stick-arm carry solve (no per-frame allocation)
  const UP_Y = new THREE.Vector3(0, 1, 0);
  const tmpShoulder = new THREE.Vector3();
  const tmpHeadW = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpEuler = new THREE.Euler();
  const qAuthored = new THREE.Quaternion();
  const qAimL = new THREE.Quaternion();
  const qAimR = new THREE.Quaternion();
  const qParentInv = new THREE.Quaternion();

  // orient a shoulder group's local +Y (the stick) at a fight-local target
  const aimStickAt = (
    shoulder: THREE.Group,
    target: THREE.Vector3,
    out: THREE.Quaternion,
  ): void => {
    shoulder.getWorldPosition(tmpShoulder);
    tmpHeadW.copy(target);
    group.localToWorld(tmpHeadW);
    tmpDir.subVectors(tmpHeadW, tmpShoulder).normalize();
    out.setFromUnitVectors(UP_Y, tmpDir);
    // world orientation -> shoulder's parent (baseGroup) local frame
    baseGroup.getWorldQuaternion(qParentInv).invert();
    out.premultiply(qParentInv);
  };

  // ---------------- pose application ----------------
  // ---------------- boy posing ----------------
  // Overhand throw layered around each release time: present the ball (first
  // volley only), coil with a deep elbow and the torso twisted away, hips-first
  // unwind, elbow snap through release, cross-body follow-through, guided
  // recovery. All three volleys share one mechanism, so it reads as the same
  // athlete instead of three unrelated poses. Keys are in u = tau - REL space.
  interface ThrowShape {
    chest: Key[]; pelvis: Key[]; shR: Key[]; elbR: Key[];
    shL: Key[]; elbL: Key[]; waistX: Key[]; chestX: Key[]; nod: Key[]; flare: Key[];
  }
  const throwShape = (withPresent: boolean): ThrowShape => ({
    // torso coil: right shoulder rotates back (+y turns +X toward -Z), holds
    // at max cock, then SNAPS through zero — the unwind lands inside ~0.3 s
    chest: [[-2.3, 0], [-0.95, 0.6], [-0.55, 0.66], [-0.3, 0.68], [-0.12, 0.24], [0.0, 0.06], [0.1, -0.3], [0.22, -0.38], [0.6, -0.12], [1.3, 0]],
    // pelvis leads the unwind at half amplitude, shifted earlier in u
    pelvis: [[-2.48, 0], [-1.13, 0.3], [-0.68, 0.34], [-0.45, 0.34], [-0.24, 0.08], [-0.08, -0.16], [0.02, -0.19], [0.35, -0.08], [1.1, 0]],
    // throwing shoulder: present lifts the arm forward (negative = forward in
    // this convention), the run-in winds it back with the elbow folded, a
    // brief hold at max cock, THEN the whip fires — shoulder drives deep past
    // the head while the elbow explodes open in ~0.3 s. The hand traces
    // behind-head -> over -> high-forward, releasing at exactly u=0.
    shR: withPresent
      ? [[-4.5, 0], [-3.9, -0.75], [-2.7, -0.75], [-2.35, -0.2],
         [-1.45, -0.75], [-1.0, -1.25], [-0.62, -1.42], [-0.34, -1.5],
         [-0.14, -1.93], [0.0, -1.95], [0.05, -2.14], [0.14, -1.62], [0.3, -0.88],
         [0.55, -0.36], [1.0, -0.12], [1.6, 0]]
      : [[-2.3, 0], [-1.45, -0.75], [-1.0, -1.25], [-0.62, -1.42], [-0.34, -1.5],
         [-0.14, -1.93], [0.0, -1.95], [0.05, -2.14], [0.14, -1.62], [0.3, -0.88],
         [0.55, -0.36], [1.0, -0.12], [1.6, 0]],
    // elbow: deep fold held at max cock, explosive extension through release
    // so the hand is high and forward AT the release instant — the snap does
    // ~1.8 rad of unfold in ~0.3 s (about 3x the old angular rate)
    elbR: withPresent
      ? [[-4.5, 0], [-3.9, -2.1], [-2.7, -2.1], [-2.35, -0.5],
         [-1.45, -1.5], [-1.0, -1.95], [-0.62, -2.1], [-0.34, -2.14],
         [-0.14, -1.0], [-0.04, -0.4], [0.0, -0.3],
         [0.05, -0.16], [0.14, -0.5], [0.3, -0.56], [0.55, -0.48], [1.0, -0.26], [1.6, 0]]
      : [[-2.3, -0.3], [-1.45, -1.5], [-1.0, -1.95], [-0.62, -2.1], [-0.34, -2.14],
         [-0.14, -1.0], [-0.04, -0.4], [0.0, -0.3],
         [0.05, -0.16], [0.14, -0.5], [0.3, -0.56], [0.55, -0.48], [1.0, -0.26], [1.6, 0]],
    // guide arm: points at the target through the coil, snaps to the chest on
    // the release and shakes loose just as fast
    shL: [[-2.3, 0], [-1.2, -0.75], [-0.5, -0.9], [-0.28, -0.95], [-0.1, -0.45], [0.05, -0.1], [0.9, 0]],
    elbL: [[-2.3, 0], [-1.2, -0.3], [-0.3, -1.1], [-0.05, -1.5], [0.15, -0.9], [0.9, 0]],
    // spine pitch distributed: arch back during the coil, drive forward through
    waistX: [[-2.3, 0], [-0.9, -0.1], [-0.55, -0.14], [-0.3, -0.15], [-0.1, 0.1], [0.02, 0.16], [0.2, 0.1], [0.7, 0], [1.4, 0]],
    chestX: [[-2.3, 0], [-0.9, -0.14], [-0.55, -0.16], [-0.3, -0.17], [-0.1, 0.16], [0.02, 0.26], [0.2, 0.18], [0.7, 0], [1.4, 0]],
    nod: [[-0.16, 0], [0.02, 0.12], [0.3, 0.04], [0.9, 0]],
    // throwing shoulder flares outward through the whip
    flare: [[-0.3, -0.08], [0.04, 0.42], [0.5, 0]],
  });
  const shiftedKeys = (ks: Key[], off: number): Key[] =>
    ks.map(([t, v]): Key => [t + off, v]);
  const shapeA = throwShape(true); // first volley gets the present-the-ball beat
  const shapeB = throwShape(false);
  const shapeC = throwShape(false);
  const shapeD = throwShape(false);
  const THROW_CH = Object.keys(shapeA) as (keyof ThrowShape)[];
  const throwTracks = {} as Record<keyof ThrowShape, Key[]>;
  for (const ch of THROW_CH) {
    throwTracks[ch] = shiftedKeys(shapeA[ch], REL1)
      .concat(
        shiftedKeys(shapeB[ch], REL2),
        shiftedKeys(shapeC[ch], REL3),
        shiftedKeys(shapeD[ch], REL4),
      )
      .sort((p, q) => p[0] - q[0]);
  }
  // smooth 0->1->0 window weight with linear fades, for one-off vignettes
  const win = (t: number, a: number, b: number, fade: number): number =>
    t <= a || t >= b ? 0 : Math.min(1, (t - a) / fade) * Math.min(1, (b - t) / fade);
  // body shake kicked by each non-fatal head hit (the fourth rides shiver3)
  const hitShake = (t: number, h: number): number => {
    const dt = t - h;
    return dt > 0 && dt < 1.6 ? Math.exp(-dt * 6.6) * Math.sin(dt * 42) * 0.05 : 0;
  };

  const boyJoints = (tau: number): void => {
    // -- reload dashes: sprint to the snow pile behind, scoop, sprint back --
    // plateau at 1 = parked at the pile; every run term fades out with it
    const dash = track(tau, [
      [0, 0],
      [7.0, 0], [7.45, 0.5], [8.1, 1],               // run 1: reload for volley 2
      [9.3, 1], [9.75, 0.55], [10.4, 0],             // coil primes at push-off; land into the whip
      [13.4, 0], [13.85, 0.5], [14.5, 1],            // run 2: reload for volley 3
      [15.7, 1], [16.15, 0.55], [16.8, 0],
      [19.8, 0], [20.25, 0.5], [20.9, 1],            // run 3: reload for volley 4
      [22.1, 1], [22.55, 0.55], [23.2, 0],
      [42.8, 0], [43.25, 0.5], [43.9, 1],            // run 4: right after the cooldown vignette
      [45.1, 1], [45.55, 0.55], [46.2, 0],
      [50, 0],
    ]);
    const scoopW = track(tau, [
      [0, 0],
      [8.1, 0], [8.35, 1], [9.05, 1], [9.3, 0],
      [14.5, 0], [14.75, 1], [15.45, 1], [15.7, 0],
      [20.9, 0], [21.15, 1], [21.85, 1], [22.1, 0],
      [43.9, 0], [44.15, 1], [44.85, 1], [45.1, 0],
      [50, 0],
    ]);
    const bx = BOY_X + (SCOOP_X - BOY_X) * dash;
    const bz = BOY_Z + (SCOOP_Z - BOY_Z) * dash;
    boyRoot.position.set(bx, surfaceY(bx, bz), bz);
    boyRoot.rotation.y = boyYaw + pileYawDelta * dash;
    // stride envelope peaks mid-dash, zero while parked at the pile or stance;
    // cadence raised for the longer sprint so the stride covers the ground
    const runAmp = Math.sin(Math.PI * Math.min(1, Math.max(0, dash)));
    const stride = Math.sin(tau * 20);

    const crouch = track(tau, [
      [0, 0], [8.1, 0], [8.35, 0.5], [9.05, 0.5], [9.3, 0],
      [14.5, 0], [14.75, 0.55], [15.45, 0.55], [15.7, 0],
      [20.9, 0], [21.15, 0.45], [21.85, 0.45], [22.1, 0],
      [43.9, 0], [44.15, 0.45], [44.85, 0.45], [45.1, 0],
      [50, 0],
    ]);
    const dig = crouch + scoopW; // combined squat-and-dig weight at the pile
    const headWatch = track(tau, [[30.4, 0], [32.4, 0.25], [38.4, 0.25], [40.4, 0]]);

    // -- idle life: whole cycles per loop keep the seam exact --
    const weightShift = Math.sin((tau / LOOP) * Math.PI * 2);
    const counterSway = Math.sin((tau / LOOP) * Math.PI * 4 + 1.3);
    const breath = Math.sin((tau / LOOP) * Math.PI * 10);

    // -- spine: posture shared across pelvis / waist / chest / neck --
    const tw = track(tau, throwTracks.chest); // torso coil/unwind this instant
    const wX = track(tau, throwTracks.waistX);
    const cX = track(tau, throwTracks.chestX);
    const nod = track(tau, throwTracks.nod);

    pelvis.position.y =
      0.5 - crouch * 0.11 - scoopW * 0.04 -
      runAmp * 0.05 * Math.abs(Math.sin(tau * 9)) + breath * 0.006;
    pelvis.rotation.x = crouch * 0.14 + runAmp * 0.06;
    pelvis.rotation.y =
      track(tau, throwTracks.pelvis) - runAmp * 0.1 * stride + weightShift * 0.025;
    pelvis.rotation.z = weightShift * 0.02;

    waist.rotation.x = 0.02 + crouch * 0.24 + scoopW * 0.1 + runAmp * 0.1 + wX;
    waist.rotation.y = 0;
    waist.rotation.z = counterSway * 0.015;
    chest.rotation.x =
      0.03 + crouch * 0.34 + scoopW * 0.18 + runAmp * 0.13 + cX + breath * 0.012;
    chest.rotation.y = tw + runAmp * 0.14 * stride;
    chest.rotation.z = counterSway * -0.018;

    // neck stabilises the gaze: counters the coil, cancels most spine pitch so
    // the head stays on target, and locks onto the head drama while it lasts
    neck.rotation.x =
      -(runAmp * 0.14 + scoopW * 0.26 + (wX + cX) * 0.45) + headWatch * 0.45 + nod;
    neck.rotation.y = -tw * 0.55 + Math.sin((tau / LOOP) * Math.PI * 2 + 0.7) * 0.05;
    headG.rotation.x = headWatch * 0.55 + 0.02;
    headG.rotation.y = 0.1;

    // -- arms: throw layers + bent-elbow run swing + dig reach --
    const shRX = track(tau, throwTracks.shR);
    const elbRX = track(tau, throwTracks.elbR);
    const shLX = track(tau, throwTracks.shL);
    const elbLX = track(tau, throwTracks.elbL);
    const flare = track(tau, throwTracks.flare);

    armR.shoulder.rotation.x =
      -0.45 + shRX + runAmp * 0.5 * stride - dig * 0.55 + breath * 0.015;
    armR.shoulder.rotation.z = -0.24 + flare;
    armR.elbow.rotation.x = -0.18 + elbRX - runAmp * 1.15 - dig * 0.5;
    armL.shoulder.rotation.x = -0.2 + shLX - runAmp * 0.5 * stride - dig * 0.55;
    armL.shoulder.rotation.z = 0.06;
    armL.elbow.rotation.x = -0.2 + elbLX - runAmp * 1.15 - dig * 0.5;

    // -- legs: thigh swing + phase-offset knee folds. Convention: positive
    // rotation.x swings a hanging limb BACKWARD, so squats drive the thigh
    // negative (knees forward over the toes) and fold the knee positive; run
    // folds peak mid-recovery while the thigh swings through forward --
    legL.hip.rotation.x = -crouch * 1.1 + runAmp * 0.85 * stride;
    legR.hip.rotation.x = -crouch * 1.1 - runAmp * 0.85 * stride;
    legL.knee.rotation.x =
      runAmp * (0.3 + 0.95 * Math.max(0, Math.cos(tau * 20 + 0.8))) + crouch * 2.5;
    legR.knee.rotation.x =
      runAmp * (0.3 + 0.95 * Math.max(0, Math.cos(tau * 20 + Math.PI + 0.8))) + crouch * 2.5;

    // -- post-fight cooldown (37.1-48.2): the drama ends and he must NOT stand
    // frozen — victory hops, an arms shake-out, two empty-handed practice
    // windmills, an over-shoulder glance that triggers the reload sprint, then
    // a ball check once packed. Every window dies to zero far from the seam. --
    const wJump = win(tau, 37.1, 38.8, 0.25);
    if (wJump > 0) {
      const hop = Math.abs(Math.sin((tau - 37.1) * (Math.PI / 0.55)));
      pelvis.position.y += wJump * hop * 0.085;
      legL.knee.rotation.x += wJump * (0.3 * (1 - hop) + 0.12);
      legR.knee.rotation.x += wJump * (0.3 * (1 - hop) + 0.12);
      armR.shoulder.rotation.x += wJump * (-2.7 + 0.15 * Math.sin(tau * 9));
      armL.shoulder.rotation.x += wJump * (-2.7 + 0.15 * Math.sin(tau * 9 + 1.2));
      armR.elbow.rotation.x += wJump * -0.15;
      armL.elbow.rotation.x += wJump * -0.15;
      chest.rotation.x += wJump * -0.08;
      neck.rotation.x += wJump * -0.12;
    }
    const wShake = win(tau, 38.8, 40.4, 0.3);
    if (wShake > 0) {
      const flap = Math.sin((tau - 38.8) * 15);
      armR.shoulder.rotation.x += wShake * -0.9;
      armL.shoulder.rotation.x += wShake * -0.9;
      armR.shoulder.rotation.z += wShake * 0.3 * flap;
      armL.shoulder.rotation.z -= wShake * 0.3 * flap;
      armR.elbow.rotation.z += wShake * 0.35 * flap;
      armL.elbow.rotation.z -= wShake * 0.35 * flap;
      chest.rotation.y += wShake * 0.1 * Math.sin((tau - 38.8) * 15 + 1.0);
      headG.rotation.y += wShake * 0.12 * Math.sin((tau - 38.8) * 15 + 0.5);
    }
    const wMill1 = win(tau, 40.4, 41.15, 0.12);
    const wMill2 = win(tau, 41.3, 42.0, 0.12);
    if (wMill1 > 0 || wMill2 > 0) {
      const s1 = Math.sin(Math.min(1, Math.max(0, (tau - 40.4) / 0.75)) * Math.PI);
      const s2 = Math.sin(Math.min(1, Math.max(0, (tau - 41.3) / 0.7)) * Math.PI);
      const sw = s1 * wMill1 + s2 * 0.85 * wMill2;
      armR.shoulder.rotation.x += -2.3 * sw;
      armR.elbow.rotation.x +=
        wMill1 * (-1.1 + 1.0 * s1) + wMill2 * (-0.9 + 0.85 * s2);
      armL.shoulder.rotation.x += -0.45 * sw;
      armL.elbow.rotation.x += -0.3 * sw;
    }
    const wGlance = win(tau, 42.1, 42.7, 0.12);
    neck.rotation.y += wGlance * 0.55;
    const wCheck = win(tau, 46.6, 48.2, 0.4);
    if (wCheck > 0) {
      armR.elbow.rotation.x += -wCheck * 0.55 + wCheck * 0.1 * Math.sin((tau - 46.6) * 6);
      armL.elbow.rotation.x += -wCheck * 0.3;
      headG.rotation.x += wCheck * 0.18;
    }

    // held ball: appears mid-scoop at the pile, gone at each release
    const heldVisible =
      tau < REL1 ||
      (tau > 8.7 && tau < REL2) ||
      (tau > 15.1 && tau < REL3) ||
      (tau > 21.5 && tau < REL4) ||
      tau > 44.5;
    heldBall.visible = heldVisible;
  };

  function applyPose(tau: number, snTau: number = tau): void {
    boyJoints(tau);

    // -- snowman: idle oscillators ride REAL time at 3x frequency (whole
    // cycles per loop stay seamless); the authored performance below rides
    // snTau, the 3x content clock --
    const sway = Math.sin((tau / LOOP) * Math.PI * 12) * 0.03; // 6 whole cycles
    const breathe = Math.sin((tau / LOOP) * Math.PI * 18) * 0.012; // 9 cycles
    const wobble2 = hitShake(tau, HIT1) + hitShake(tau, HIT2) + hitShake(tau, HIT3);
    const shiver3 =
      snTau > HIT_HEAD && snTau < HIT_HEAD + 1 ? Math.exp(-(snTau - HIT_HEAD) * 3) * Math.sin((snTau - HIT_HEAD) * 16) * 0.05 : 0;
    // startle wiggle when it realises the head is gone — bridges the settle
    // and the twist so neither reads as dead air
    const notice =
      snTau > 34.6 && snTau < 36.4
        ? Math.exp(-(snTau - 34.6) * 2.5) * Math.sin((snTau - 34.6) * 13) * 0.04
        : 0;
    const lean = track(snTau, [
      [0, 0], [35.5, 0], [38.5, 0.16], [41.5, 0.34], [46, 0.4],
      [52, 0.22], [54.5, 0.06], [56, 0], [66, 0],
    ]);
    baseGroup.rotation.x = lean + wobble2 + shiver3;
    baseGroup.rotation.z = sway + breathe + notice;
    baseGroup.position.y = BASE_R * 0.9 - Math.abs(wobble2) * 0.2;
    // the head falls behind: twist a full 180° to face it, fetch it, then twist
    // back while carrying — same arc out and back reads as one continuous motion
    const bodyTurn = track(snTau, [
      [0, 0], [37, 0], [41.5, Math.PI], [47.5, Math.PI], [52, 0], [66, 0],
    ]);
    snowRoot.rotation.y = snowYaw + bodyTurn;

    const reach = track(snTau, [
      [0, 0], [40, 0], [43, 1], [46, 1],
      [52, 1], [54.5, 0], [66, 0],
    ]);
    const pat =
      snTau > 55.5 && snTau < 59.5
        ? Math.sin((snTau - 55.5) * 9) * 0.5 * Math.min(1, (59.5 - snTau) / 1.2)
        : 0;
    const wiggle =
      snTau > 59.5 && snTau < 61.5
        ? Math.sin((snTau - 59.5) * 12) * 0.05 * Math.min(1, (61.5 - snTau) / 1.0)
        : 0;
    baseGroup.rotation.z += wiggle;

    // -- head: seated -> knocked off -> carried -> re-seated --
    // computed before the arms so the carry solve below can aim at it
    let hp: THREE.Vector3;
    let hrx = 0;
    let hrz = 0;
    let hry = snowYaw;
    if (snTau < HIT_HEAD) {
      hp = seatLocal.clone();
      hp.y += breathe * 0.4;
      // hits 1-3 rattle the head in its socket: a decaying thump away from
      // the thrower that never comes close to detaching it
      for (const h of JOLT_HITS) {
        const dt = snTau - h;
        if (dt > 0 && dt < 1.4) {
          const k = Math.exp(-dt * 4.5) * Math.sin(dt * 24);
          hrx += k * 0.11;
          hrz += k * 0.07;
          hp.addScaledVector(knockDir, k * 0.045);
          hp.y -= Math.abs(k) * 0.02;
        }
      }
    } else if (snTau < FALL_END) {
      const f = sampleFall(snTau);
      hp = f.p;
      // start turning the face to camera while still rolling, so the settle
      // into the comedic pause never shows a blank white ball
      const kb = ease(Math.min(1, Math.max(0, (snTau - (FALL_END - 1.5)) / 1.5)));
      hrx = f.rx + (-1.05 - f.rx) * kb;
      hrz = f.rz + (0.12 - f.rz) * kb;
      const camYawB = Math.atan2(8.0 - hp.x, 10.8 - hp.z);
      hry = snowYaw + (camYawB - snowYaw) * kb;
    } else if (snTau < 46) {
      hp = restPos.clone();
      // lie on its back, face tilted to the default camera: coal eyes, smile
      // and carrot stay visible instead of vanishing white-on-white
      const k = ease(Math.min(1, Math.max(0, (snTau - (FALL_END - 1.5)) / 1.5)));
      hrx = finalFallRot.rx + (-1.05 - finalFallRot.rx) * k;
      hrz = finalFallRot.rz + (0.12 - finalFallRot.rz) * k;
      const camYaw = Math.atan2(8.0 - hp.x, 10.8 - hp.z);
      hry = snowYaw + (camYaw - snowYaw) * k;
    } else if (snTau < 54) {
      // carried: rest -> bow around the shoulder side and over the top -> seat;
      // the wide hump (sin^0.75) keeps the head clear of the body in transit
      const u = ease((snTau - 46) / 8);
      const bump = Math.sin(u * Math.PI) ** 0.75;
      hp = restPos
        .clone()
        .lerp(seatLocal, u)
        .add(tmpV.set(perp.x * bump * 0.7, bump * 1.3, perp.z * bump * 0.7));
      hrx = -1.05 * (1 - u);
      hrz = 0;
      hry = snowYaw;
    } else {
      hp = seatLocal.clone();
      const settle = Math.exp(-(snTau - 54) * 2.5);
      hrx = Math.sin((snTau - 54) * 10) * 0.06 * settle;
      hrz = Math.sin((snTau - 54) * 8) * 0.05 * settle;
    }

    // refresh world matrices so the arm solve reads true shoulder poses
    group.updateMatrixWorld(true);

    const armRestZ = 1.15;
    const reachZ = 1.3;
    const stickLZ = armRestZ + reach * (reachZ - armRestZ) + pat * 0.12 + sway * 2;
    const stickRZ = -armRestZ - reach * (reachZ - armRestZ) - pat * 0.12 + sway * 2;
    const stickX = reach * 0.9; // reach down and forward over the fallen head
    // while the head is lifted back onto the body the sticks act as hands:
    // blend the authored reach into an aim-at-head pose so the tips stay glued
    // to the snowball instead of the head floating free of the arms
    const carryW = track(snTau, [[45, 0], [46.3, 1], [52.8, 1], [54.3, 0]]);
    if (carryW > 0) {
      aimStickAt(stickL, hp, qAimL);
      aimStickAt(stickR, hp, qAimR);
    }
    tmpEuler.set(stickX, 0, stickLZ);
    qAuthored.setFromEuler(tmpEuler);
    stickL.quaternion.slerpQuaternions(qAuthored, qAimL, carryW);
    tmpEuler.set(stickX, 0, stickRZ);
    qAuthored.setFromEuler(tmpEuler);
    stickR.quaternion.slerpQuaternions(qAuthored, qAimR, carryW);
    snHead.position.copy(hp);
    snHead.rotation.set(hrx, hry, hrz);
    // ground shadow tracks the detached head, fading once it is re-seated
    const shadowOn = snTau >= HIT_HEAD && snTau < 53;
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
    carrot.rotation.y = track(snTau, [[55.5, 0], [57, 0.25], [58.5, -0.1], [59.5, 0], [66, 0]]);

    // -- snowball flights and puffs --
    const flights: Array<[number, number, number]> = [
      [REL1, HIT1, 0],
      [REL2, HIT2, 1],
      [REL3, HIT3, 2],
      [REL4, HIT_HEAD, 3],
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
    applyPose(tau, snowClock(tau));
  };

  // settle the loop start before the first frame
  applyPose(0, snowClock(0));

  return {
    group,
    update,
    debugSetTime: (t) => {
      debugT = t;
    },
  };
}