import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceY } from './planet';
import { mulberry32 } from './tree';
import { softShadowTexture, woolBumpTexture } from './textures';
import bleat1Url from './assets/sheep/bleat1.ogg';
import bleat2Url from './assets/sheep/bleat2.ogg';
import bleat3Url from './assets/sheep/bleat3.ogg';

/**
 * A small flock: five sheep and two lambs wandering the open snow field.
 * They roam anywhere on the meadow (soft-stepping around the tree and gift
 * cluster) at a lazy pace: long grazes, short strolls, the odd rest.
 */

const WOOL = 0xf2efe6;
const FACE = 0x5a4c3e;
const LEG = 0x4a4036;

const ADULTS = 5;
const LAMBS = 2;
const ROAM_RADIUS = 12;
const EXCLUDE_RADIUS = 3.8; // tree skirt + gift cluster
const WALK_SPEED = 0.22; // metres per second — deliberately unhurried
const STARTLE_TIME = 0.7; // seconds a tapped sheep holds its alert head-raise

type State = 'idle' | 'walk' | 'graze' | 'rest';

interface Unit {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  legA: THREE.Group;
  legB: THREE.Group;
  scale: number;
  state: State;
  timer: number;
  heading: number;
  target: THREE.Vector3;
  phase: number;
  hopTimer: number;
  hopY: number;
  baseY: number;
  startle: number; // seconds of alert head-raise left after a tap-bleat
}

function woolGeometry(rand: () => number, s: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // body runs along +Z (the facing direction); x is lateral
  const puff = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): void => {
    const g = new THREE.SphereGeometry(r * s, 12, 10);
    g.scale(sx, sy, sz);
    g.translate(x * s, y * s, z * s);
    // per-puff warm/cool value variation keeps the fleece from reading flat
    const shade = 0.86 + rand() * 0.14;
    const warm = rand() * 0.05;
    const count = g.getAttribute('position')!.count;
    const cols = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      cols[i * 3] = shade;
      cols[i * 3 + 1] = shade - warm * 0.35;
      cols[i * 3 + 2] = shade - warm;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    parts.push(g);
  };
  // core barrel of the fleece
  puff(0.3, 0, 0.36, 0, 0.92, 0.95, 1.3);
  // shoulder, rump and saddle puffs give the outline a woolly silhouette
  puff(0.19, 0.1, 0.4, 0.26);
  puff(0.19, -0.1, 0.4, 0.26);
  puff(0.2, 0.08, 0.4, -0.27);
  puff(0.2, -0.08, 0.38, -0.27);
  puff(0.17, 0.06, 0.56, 0.02);
  puff(0.15, -0.1, 0.55, -0.05);
  // tail dock
  puff(0.09, 0, 0.42, -0.42);
  for (let i = 0; i < 6; i++) {
    const a = rand() * Math.PI * 2;
    const r = 0.16 + rand() * 0.14;
    puff(0.1 + rand() * 0.05, Math.cos(a) * r, 0.42 + rand() * 0.16, Math.sin(a) * r);
  }
  return mergeGeometries(parts)!;
}

function faceGeometry(s: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const skull = new THREE.SphereGeometry(0.115 * s, 10, 8);
  skull.scale(0.92, 0.95, 1.15);
  skull.translate(0, 0, 0.1 * s);
  parts.push(skull);
  const muzzle = new THREE.SphereGeometry(0.07 * s, 9, 7);
  muzzle.scale(0.85, 0.8, 1.1);
  muzzle.translate(0, -0.045 * s, 0.2 * s);
  parts.push(muzzle);
  for (const side of [-1, 1]) {
    const ear = new THREE.SphereGeometry(0.055 * s, 8, 6);
    ear.scale(1.5, 0.55, 0.9);
    ear.rotateZ(side * 0.5);
    ear.translate(side * 0.12 * s, 0.05 * s, 0.06 * s);
    parts.push(ear);
  }
  return mergeGeometries(parts)!;
}

function capGeometry(s: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.085 * s, 9, 7);
  g.scale(1.05, 0.8, 1.05);
  g.translate(0, 0.075 * s, 0.06 * s);
  return g;
}

function legPairGeometry(s: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const paint = (geo: THREE.BufferGeometry, r: number, g: number, b: number): void => {
      const count = geo.getAttribute('position')!.count;
      const cols = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        cols[i * 3] = r;
        cols[i * 3 + 1] = g;
        cols[i * 3 + 2] = b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    };
    for (const [x, z] of [
      [0.13, 0.16],
      [-0.13, -0.16],
    ] as Array<[number, number]>) {
      const g = new THREE.CylinderGeometry(0.032 * s, 0.038 * s, 0.26 * s, 6);
      g.translate(x * s, -0.13 * s, z * s);
      paint(g, 1, 1, 1);
      parts.push(g);
      const hoof = new THREE.CylinderGeometry(0.038 * s, 0.044 * s, 0.05 * s, 6);
      hoof.translate(x * s, -0.235 * s, z * s);
      paint(hoof, 0.16, 0.13, 0.11);
      parts.push(hoof);
    }
  return mergeGeometries(parts)!;
}

export interface Flock {
  group: THREE.Group;
  update(dt: number, elapsed: number): void;
  /** Nearest sheep under the ray (for tap-to-bleat), or null. */
  hitTest(raycaster: THREE.Raycaster): { unit: Unit; dist: number } | null;
  /** Cry once; startles the given sheep visually when provided. */
  bleat(u?: Unit): void;
}

export function createFlock(): Flock {
  const rand = mulberry32(20261224);
  const group = new THREE.Group();
  const woolTex = woolBumpTexture();
  woolTex.repeat.set(3, 3);
  const woolMat = new THREE.MeshLambertMaterial({
    color: WOOL,
    vertexColors: true,
    bumpMap: woolTex,
    bumpScale: 0.022,
  });
  const faceMat = new THREE.MeshLambertMaterial({ color: FACE });
  const legMat = new THREE.MeshLambertMaterial({ color: LEG, vertexColors: true });
  const muzzleMat = new THREE.MeshLambertMaterial({ color: 0x8a7a68 });
  const eyeMat = new THREE.MeshPhysicalMaterial({
    color: 0x120d08,
    roughness: 0.08,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  });
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xd8e6ff });
  const hornMat = new THREE.MeshLambertMaterial({ color: 0xd8cbaf });
  const shadowMat = new THREE.MeshBasicMaterial({
    map: softShadowTexture(),
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });

  const units: Unit[] = [];

  const makeUnit = (scale: number): Unit => {
    const s = scale;
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    body.add(new THREE.Mesh(woolGeometry(rand, s), woolMat));

    const head = new THREE.Group();
    head.position.set(0, 0.44 * s, 0.42 * s);
    head.add(new THREE.Mesh(faceGeometry(s), faceMat));
    head.add(new THREE.Mesh(capGeometry(s), woolMat));

    // lighter muzzle pad, glossy eyes and curled horns
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.052 * s, 10, 8), muzzleMat);
    muzzle.scale.set(0.85, 0.7, 0.8);
    muzzle.position.set(0, -0.05 * s, 0.235 * s);
    head.add(muzzle);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018 * s, 10, 8), eyeMat);
      eye.position.set(side * 0.055 * s, 0.02 * s, 0.185 * s);
      head.add(eye);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.006 * s, 6, 5), glintMat);
      glint.position.set(side * 0.05 * s, 0.028 * s, 0.2 * s);
      head.add(glint);
    }
    if (scale >= 0.7) {
      for (const side of [-1, 1]) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.07 * s, 0.1 * s, 0.04 * s),
          new THREE.Vector3(side * 0.16 * s, 0.2 * s, 0.0),
          new THREE.Vector3(side * 0.2 * s, 0.16 * s, -0.09 * s),
          new THREE.Vector3(side * 0.15 * s, 0.08 * s, -0.15 * s),
        ]);
        const horn = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 14, 0.022 * s, 7, false),
          hornMat,
        );
        head.add(horn);
      }
    } else {
      for (const side of [-1, 1]) {
        const bud = new THREE.Mesh(new THREE.SphereGeometry(0.024 * s, 8, 6), hornMat);
        bud.position.set(side * 0.06 * s, 0.09 * s, 0.03 * s);
        head.add(bud);
      }
    }
    body.add(head);

    // diagonal pairs swing together, like a real trot
    const legA = new THREE.Group();
    legA.position.y = 0.26 * s;
    legA.add(new THREE.Mesh(legPairGeometry(s), legMat));
    const legB = new THREE.Group();
    legB.position.y = 0.26 * s;
    legB.add(new THREE.Mesh(legPairGeometry(s), legMat));
    // mirror legB so the other diagonal pair sits opposite
    legB.scale.z = -1;
    body.add(legA, legB);

    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.15 * s, 1.15 * s), shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.012;
    root.add(shadow);
    group.add(root);

    const u: Unit = {
      root,
      body,
      head,
      legA,
      legB,
      scale: s,
      state: 'idle',
      timer: rand() * 3,
      heading: rand() * Math.PI * 2,
      target: new THREE.Vector3(),
      phase: rand() * 10,
      hopTimer: 1 + rand() * 3,
      hopY: 0,
      baseY: 0,
      startle: 0,
    };
    units.push(u);
    return u;
  };

  const spawnAt = (u: Unit): void => {
    const a = rand() * Math.PI * 2;
    const r = 4.6 + rand() * (ROAM_RADIUS - 5.2);
    u.root.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    u.heading = rand() * Math.PI * 2;
  };

  const addBell = (u: Unit): void => {
    const s = u.scale;
    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.12 * s, 0.018 * s, 6, 18),
      new THREE.MeshLambertMaterial({ color: 0xa83232 }),
    );
    collar.position.set(0, 0.42 * s, 0.46 * s);
    u.body.add(collar);
    const bell = new THREE.Mesh(
      new THREE.SphereGeometry(0.035 * s, 10, 8),
      new THREE.MeshStandardMaterial({
        color: 0xd9ad4a,
        roughness: 0.28,
        metalness: 0.8,
      }),
    );
    bell.position.set(0, 0.3 * s, 0.52 * s);
    u.body.add(bell);
  };

  for (let i = 0; i < ADULTS; i++) {
    const u = makeUnit(0.9 + rand() * 0.2);
    if (i === 0) addBell(u);
    spawnAt(u);
  }
  for (let i = 0; i < LAMBS; i++) spawnAt(makeUnit(0.55 + rand() * 0.06));
  // Does the straight walk from `from` to `to` cut through the tree cluster?
  const crossesTree = (from: THREE.Vector3, to: THREE.Vector3): boolean => {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const len2 = dx * dx + dz * dz;
    if (len2 < 1e-6) return from.length() < EXCLUDE_RADIUS;
    let t = -(from.x * dx + from.z * dz) / len2;
    t = Math.max(0, Math.min(1, t));
    const cx = from.x + dx * t;
    const cz = from.z + dz * t;
    return Math.hypot(cx, cz) < EXCLUDE_RADIUS;
  };

  const pickTarget = (u: Unit): void => {
    for (let attempt = 0; attempt < 8; attempt++) {
      const a = rand() * Math.PI * 2;
      const r = 4.2 + rand() * (ROAM_RADIUS - 4.6);
      u.target.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      if (!crossesTree(u.root.position, u.target)) return;
    }
    // fallback: step sideways along the exclusion ring
    const p = u.root.position;
    u.target.set(-p.z, 0, p.x).normalize().multiplyScalar(EXCLUDE_RADIUS + 1.5);
  };

  const nextstate = (u: Unit): void => {
    const roll = rand();
    if (roll < 0.42) {
      u.state = 'graze';
      u.timer = 3 + rand() * 4;
    } else if (roll < 0.72) {
      u.state = 'walk';
      u.timer = 3 + rand() * 4;
      pickTarget(u);
    } else if (roll < 0.86) {
      u.state = 'rest';
      u.timer = 4 + rand() * 5;
    } else {
      u.state = 'idle';
      u.timer = 2 + rand() * 4;
    }
  };

  const update = (dt: number, elapsed: number): void => {
    for (const u of units) {
      u.timer -= dt;
      if (u.timer <= 0) nextstate(u);

      const speed = u.scale < 0.7 ? WALK_SPEED * 1.35 : WALK_SPEED;
      let moving = false;

      if (u.state === 'walk') {
        const p = u.root.position;
        const dx = u.target.x - p.x;
        const dz = u.target.z - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.25) {
          u.state = 'idle';
          u.timer = 1.5 + rand() * 3;
        } else {
          const want = Math.atan2(dx, dz);
          let diff = want - u.heading;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          u.heading += diff * Math.min(1, dt * 3.2);
          const step = Math.min(dist, speed * dt);
          p.x += Math.sin(u.heading) * step;
          p.z += Math.cos(u.heading) * step;
          moving = true;
          // stay inside the meadow even if steered off-course
          const r = Math.hypot(p.x, p.z);
          if (r > ROAM_RADIUS) {
            p.x *= ROAM_RADIUS / r;
            p.z *= ROAM_RADIUS / r;
            pickTarget(u);
          }
          if (r < EXCLUDE_RADIUS * 0.8) {
            const push = EXCLUDE_RADIUS / Math.max(0.5, r);
            p.x *= push;
            p.z *= push;
            pickTarget(u);
          }
        }
      }

      // legs
      if (moving) {
        u.phase += dt * 9;
        const swing = Math.sin(u.phase) * 0.42;
        u.legA.rotation.x = swing;
        u.legB.rotation.x = -swing;
      } else {
        u.legA.rotation.x *= Math.max(0, 1 - dt * 6);
        u.legB.rotation.x *= Math.max(0, 1 - dt * 6);
      }

      // head: graze dips to the snow with nibble bobs; rest lifts lazily
      let headPitch = 0;
      if (u.state === 'graze') {
        headPitch = -0.85 + Math.sin(elapsed * 6.5 + u.phase) * 0.07;
      } else if (u.state === 'rest') {
        headPitch = 0.18;
      } else if (u.state === 'idle') {
        headPitch = Math.sin(elapsed * 0.7 + u.phase) * 0.06;
      }
      // tapped: snap the head up in protest, easing back as the startle fades
      if (u.startle > 0) {
        u.startle = Math.max(0, u.startle - dt);
        const p = 1 - u.startle / STARTLE_TIME;
        headPitch = Math.max(headPitch, 0.55 * Math.sin(p * Math.PI));
      }
      u.head.rotation.x += (headPitch - u.head.rotation.x) * Math.min(1, dt * 5);
      u.head.rotation.z = Math.sin(elapsed * 0.9 + u.phase * 2) * 0.05;

      // body settle: rests sink, walks bob faintly
      let bodyY = 0;
      if (u.state === 'rest') bodyY = -0.13 * u.scale;
      if (moving) bodyY += Math.sin(u.phase * 2) * 0.008;
      u.baseY += (bodyY - u.baseY) * Math.min(1, dt * 4);

      // lambs hop now and then while out walking
      if (u.scale < 0.7 && u.state === 'walk') {
        u.hopTimer -= dt;
        if (u.hopTimer <= 0) {
          u.hopTimer = 1.6 + rand() * 2.6;
          u.hopY = 0.0001;
        }
      }
      if (u.hopY > 0) {
        u.hopY += dt * 2.6;
        if (u.hopY >= 1) u.hopY = 0;
        else u.body.position.y = u.baseY + Math.sin(u.hopY * Math.PI) * 0.09 * u.scale;
      } else {
        u.body.position.y = u.baseY;
      }

      u.root.rotation.y = u.heading;
      // follow the planet's curve so feet stay in the snow
      u.root.position.y = surfaceY(u.root.position.x, u.root.position.z);
    }
  };

  // ---- tap-to-bleat: real sheep samples, lazy-decoded on first cry ----
  const BLEAT_URLS = [bleat1Url, bleat2Url, bleat3Url];
  let audioCtx: AudioContext | null = null;
  let bleatBuffers: AudioBuffer[] | null = null;
  let lastBleatIdx = -1;

  const hitTest = (
    raycaster: THREE.Raycaster,
  ): { unit: Unit; dist: number } | null => {
    const hits = raycaster.intersectObjects(
      units.map((u) => u.root),
      true,
    );
    if (hits.length === 0) return null;
    let node: THREE.Object3D | null = hits[0]!.object;
    while (node && !units.some((u) => u.root === node)) node = node.parent;
    const matched = units.find((u) => u.root === node);
    return matched ? { unit: matched, dist: hits[0]!.distance } : null;
  };

  const bleat = (u?: Unit): void => {
    if (u) {
      u.startle = STARTLE_TIME;
      // lambs add a little hop on top of the head-raise
      if (u.scale < 0.7 && u.hopY === 0) u.hopY = 0.0001;
    }
    void (async () => {
      try {
        audioCtx ??= new AudioContext();
        if (audioCtx.state === 'suspended') void audioCtx.resume();
        const ctx = audioCtx;
        if (!bleatBuffers) {
          bleatBuffers = await Promise.all(
            BLEAT_URLS.map(async (url) => {
              const res = await fetch(url);
              if (!res.ok) throw new Error(`bleat sample ${res.status}`);
              return ctx.decodeAudioData(await res.arrayBuffer());
            }),
          );
        }
        let idx = Math.floor(Math.random() * bleatBuffers.length);
        if (idx === lastBleatIdx) idx = (idx + 1) % bleatBuffers.length; // no instant repeats
        lastBleatIdx = idx;
        const buf = bleatBuffers[idx];
        if (!buf) return;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        // lambs cry higher; everyone gets a touch of natural detune
        src.playbackRate.value =
          (u && u.scale < 0.7 ? 1.22 : 1) * (0.96 + Math.random() * 0.08);
        const gain = ctx.createGain();
        gain.gain.value = 0.8;
        src.connect(gain).connect(ctx.destination);
        src.start();
      } catch {
        // audio unavailable — the head-raise still reads as a reaction
      }
    })();
  };

  return { group, update, hitTest, bleat };
}