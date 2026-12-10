import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceY } from './planet';
import bark1Url from './assets/barks/bark1.ogg';
import bark2Url from './assets/barks/bark2.ogg';
import bark3Url from './assets/barks/bark3.ogg';
import bark4Url from './assets/barks/bark4.ogg';
import bark5Url from './assets/barks/bark5.ogg';
import bark6Url from './assets/barks/bark6.ogg';
import bark7Url from './assets/barks/bark7.ogg';
import { softShadowTexture, woolBumpTexture } from './textures';

export interface Dog {
  group: THREE.Group;
  update(dt: number, elapsed: number): void;
  bark(): void;
  isBarking(): boolean;
  hitTest(raycaster: THREE.Raycaster): number | null;
  /** Current behavior state; lets the model lab find poses deterministically. */
  getState(): State;
  /** Point of interest on the ground (e.g. the snow message's writing edge).
   *  The dog drops whatever it is doing and goes to watch it; null = stand down. */
  setAttention(tip: THREE.Vector3 | null): void;
}

type State =
  | 'run'
  | 'sit'
  | 'lie'
  | 'walk-gift'
  | 'sniff'
  | 'bow'
  | 'bark'
  | 'go-watch'
  | 'watch'
  | 'admire';

// warmer, creamier coat — soft tones read cuter under cool night light
const BROWN = 0x96663c;
const DARK_BROWN = 0x74492a;
const TAN = 0xd9b98c;
// coat tints: per-tuft vertex colors give depth without extra polygons
const COAT_BASE = new THREE.Color(BROWN);
const COAT_WARM = new THREE.Color(0xa0693a);
const COAT_LIGHT = new THREE.Color(0xad7a4a);
const TAN_C = new THREE.Color(TAN); // tail-tip vertex color

function furPuff(radius: number, color: number): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 12, 10),
    new THREE.MeshLambertMaterial({ color, flatShading: false }),
  );
}

export function createDog(giftSpots: THREE.Vector3[], camera: THREE.Camera): Dog {
  const group = new THREE.Group();
  // toy-bred-up: reads clearly against the tree from every vantage
  group.scale.setScalar(1.4);

  const furTex = woolBumpTexture();
  furTex.repeat.set(4, 4);
  const bodyMat = new THREE.MeshLambertMaterial({
    color: BROWN,
    bumpMap: furTex,
    bumpScale: 0.012,
  });
  const tanMat = new THREE.MeshLambertMaterial({ color: TAN });
  const eyeMat = new THREE.MeshPhysicalMaterial({
    color: 0x140d08,
    roughness: 0.08,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  });
  const noseMat = new THREE.MeshPhysicalMaterial({
    color: 0x17100d,
    roughness: 0.16,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
  });

  // torso: one smooth body. The old curly-fur puff cluster read as discrete
  // blobs against the silhouette; overlapping smooth volumes of the same
  // material give one continuous sausage-with-rounded-ends shape instead.
  const torso = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.3, 8, 14), bodyMat);
  body.rotation.x = Math.PI / 2;
  torso.add(body);
  // rump and shoulders: gently rounded ends of the same silhouette
  const rump = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), bodyMat);
  rump.position.set(0, 0.005, -0.17);
  rump.scale.set(0.94, 0.92, 1.0);
  torso.add(rump);
  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 12), bodyMat);
  shoulders.position.set(0, 0.01, 0.17);
  shoulders.scale.set(0.95, 0.95, 1.0);
  torso.add(shoulders);
  // curly-fur coat: small seeded puffs half-embedded in the body surface so
  // the silhouette scallops like a fur coat instead of carrying a few big
  // discrete blobs. Merged into one mesh: same look, one draw call.
  let seed = 20261225;
  const prand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  // body capsule: radius 0.11, cylinder half-length 0.15
  const surfR = (z: number): number => {
    const dz = Math.max(0, Math.abs(z) - 0.15);
    return Math.sqrt(Math.max(0.0001, 0.11 * 0.11 - dz * dz));
  };
  const coatGeos: THREE.BufferGeometry[] = [];
  const creamGeos: THREE.BufferGeometry[] = [];
  // Tufted fur: puffs placed in overlapping clumps along the upper back,
  // shoulders and hips — plus a left-flank cluster so the spine silhouette
  // holds up from every angle. Clump members sit close enough that their
  // edges intersect like fur, instead of reading as isolated chips on the
  // smooth base. Tufts stand proud (shallow embed) so each clump has volume.
  const addTuft = (z: number, a: number, mul: number): void => {
    const sy = Math.sin(a);
    if (sy < -0.75) return; // keep the leg/hip zone clean
    const r = (0.035 + prand() * 0.028) * mul;
    const d = surfR(z) - r * (0.3 + prand() * 0.25); // proud tufts
    const puff = new THREE.SphereGeometry(r, 8, 7);
    puff.scale(1, 1, 1.4); // fur lies along the body axis
    puff.translate(Math.cos(a) * d, sy * d, z);
    // per-tuft tonal variation via vertex colors — no extra polygons
    const tint = prand();
    const col = tint < 0.22 ? COAT_WARM : tint < 0.4 ? COAT_LIGHT : COAT_BASE;
    const n = puff.getAttribute('position')!.count;
    const cols = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) {
      cols[v * 3] = col.r;
      cols[v * 3 + 1] = col.g;
      cols[v * 3 + 2] = col.b;
    }
    puff.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    coatGeos.push(puff);
  };
  const TOP = Math.PI / 2;
  // upper-back clump along the spine
  addTuft(-0.02, TOP, 1.3);
  addTuft(0.06, TOP + 0.25, 1.1);
  addTuft(-0.1, TOP - 0.2, 1.0);
  // shoulder clump wrapping both sides; the front tufts sit lower and back
  // so they don't swallow the base of the ears
  addTuft(0.08, TOP - 1.25, 1.05);
  addTuft(0.15, TOP - 1.5, 1.0);
  addTuft(0.08, TOP + 1.25, 1.05);
  addTuft(0.15, TOP + 1.5, 1.0);
  // hip clump capping the rear and wrapping its sides
  addTuft(-0.22, TOP, 1.3);
  addTuft(-0.2, TOP + 0.8, 1.1);
  addTuft(-0.2, TOP - 0.8, 1.1);
  // flanks of the spine: balance the silhouette from any camera angle
  addTuft(-0.04, TOP + 1.2, 1.1);
  addTuft(0.05, TOP + 1.0, 0.9);
  addTuft(-0.12, TOP + 1.1, 1.0);
  addTuft(-0.04, TOP - 1.2, 1.0);
  // chest ruff: overlapping plump ovals seated ON the chest surface and
  // rotated to follow its natural curve. Each lobe sits on the shoulder-
  // sphere surface, flattened along the local normal (pushed close to the
  // body) and angled to the surface so the ruff drapes with the chest
  // instead of standing off it flat.
  const CHEST_C = new THREE.Vector3(0, 0.01, 0.17);
  const CHEST_R = 0.105;
  const ruffDirs: Array<[number, number, number, number]> = [
    // direction from chest center, lobe radius
    [0, 0.25, 0.95, 0.05],
    [0, -0.15, 0.98, 0.05],
    [-0.45, -0.05, 0.88, 0.042],
    [0.45, -0.05, 0.88, 0.042],
    [0, -0.55, 0.83, 0.04],
  ];
  for (const [dx, dy, dz, r] of ruffDirs) {
    const n = new THREE.Vector3(dx, dy, dz).normalize();
    const oval = new THREE.SphereGeometry(r, 10, 8);
    oval.scale(1, 1.15, 0.6); // plump lobe, flattened along its normal
    oval.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        n,
      ),
    );
    oval.translate(
      CHEST_C.x + n.x * (CHEST_R - 0.012),
      CHEST_C.y + n.y * (CHEST_R - 0.012),
      CHEST_C.z + n.z * (CHEST_R - 0.012),
    );
    creamGeos.push(oval);
  }
  const coatMesh = new THREE.Mesh(
    mergeGeometries(coatGeos, false)!,
    // vertex colors carry the per-tuft tints; material color stays white
    new THREE.MeshLambertMaterial({ vertexColors: true }),
  );
  torso.add(coatMesh);
  const creamMesh = new THREE.Mesh(mergeGeometries(creamGeos, false)!, tanMat);
  torso.add(creamMesh);
  // neck bridging torso and head so the head isn't stacked on the body
  const neck = furPuff(0.06, BROWN);
  neck.position.set(0, 0.05, 0.16);
  neck.scale.set(0.9, 0.8, 1.2);
  torso.add(neck);
  // torso sits high so the legs show below the body line
  torso.position.y = 0.3;
  group.add(torso);

  // head group: skull, muzzle, nose, floppy ears, eyes
  const head = new THREE.Group();
  const skull = furPuff(0.085, BROWN);
  head.add(skull);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), tanMat);
  muzzle.scale.set(0.8, 0.7, 1.5);
  muzzle.position.set(0, 0.0, 0.1);
  head.add(muzzle);
  // button nose: bigger and rounder
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), noseMat);
  nose.position.set(0, 0.0, 0.17);
  head.add(nose);
  const ears: THREE.Mesh[] = [];
  // soft steel highlight, kept well under the bloom threshold (0.82) so the
  // eyes never glow like lights — a highlight, not a lamp
  const glintMat = new THREE.MeshBasicMaterial({ color: 0x9fb2cc });
  for (const side of [-1, 1]) {
    const ear = furPuff(0.045, DARK_BROWN);
    ear.scale.set(0.45, 1.7, 0.8);
    ear.position.set(side * 0.082, -0.045, -0.02);
    head.add(ear);
    ears.push(ear);
    // big glossy eyes with a highlight glint — the main cuteness lever
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), eyeMat);
    eye.position.set(side * 0.04, 0.025, 0.075);
    head.add(eye);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 5), glintMat);
    glint.position.set(side * 0.032, 0.035, 0.088);
    head.add(glint);
    // soft tan brow gives the face an expressive, friendly read
    const brow = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), tanMat);
    brow.scale.set(1.2, 0.45, 0.55);
    brow.position.set(side * 0.04, 0.052, 0.073);
    head.add(brow);
  }
  // slight head oversize keeps it charming without plush-toy roundness
  head.scale.setScalar(1.1);
  // topknot: three small spheres seated on the skull crown (skull is a
  // 0.085 sphere, so crown sits at y ~0.085 — higher and the tuft floats)
  const knot1 = new THREE.SphereGeometry(0.034, 8, 7);
  knot1.translate(0, 0.088, -0.02);
  const knot2 = new THREE.SphereGeometry(0.026, 7, 6);
  knot2.translate(0.024, 0.078, -0.042);
  const knot3 = new THREE.SphereGeometry(0.024, 7, 6);
  knot3.translate(-0.022, 0.08, -0.045);
  const topknot = new THREE.Mesh(
    mergeGeometries([knot1, knot2, knot3], false)!,
    new THREE.MeshLambertMaterial({ color: BROWN }),
  );
  head.add(topknot);
  head.position.set(0, 0.12, 0.22);
  torso.add(head);

  // tail: one merged tapered tuft (vertex colors carry the cream tip),
  // prouder and fuller than the old three-sphere chain
  const t1 = new THREE.SphereGeometry(0.05, 9, 8);
  const t2 = new THREE.SphereGeometry(0.04, 8, 7);
  t2.translate(0, 0.055, -0.02);
  const t3 = new THREE.SphereGeometry(0.03, 7, 6);
  t3.translate(0, 0.1, -0.05);
  const tailGeo = mergeGeometries([t1, t2, t3], false)!;
  const tpos = tailGeo.getAttribute('position')!;
  const tcols = new Float32Array(tpos.count * 3);
  for (let v = 0; v < tpos.count; v++) {
    const c = tpos.getY(v) > 0.075 ? TAN_C : COAT_BASE;
    tcols[v * 3] = c.r;
    tcols[v * 3 + 1] = c.g;
    tcols[v * 3 + 2] = c.b;
  }
  tailGeo.setAttribute('color', new THREE.BufferAttribute(tcols, 3));
  const tail = new THREE.Mesh(
    tailGeo,
    new THREE.MeshLambertMaterial({ vertexColors: true }),
  );
  tail.position.set(0, 0.07, -0.23);
  tail.rotation.x = -0.55;
  torso.add(tail);

  // legs with hip pivots so they can swing
  const legs: THREE.Group[] = [];
  const legSpots: Array<[number, number]> = [
    [0.055, 0.16],
    [-0.055, 0.16],
    [0.055, -0.16],
    [-0.055, -0.16],
  ];
  for (const [x, z] of legSpots) {
    const hip = new THREE.Group();
    hip.position.set(x, -0.02, z);
    // stubby legs with big paws: toddler proportions
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.2, 6), tanMat);
    leg.position.y = -0.1;
    hip.add(leg);
    const paw = furPuff(0.042, TAN);
    paw.position.y = -0.19;
    hip.add(paw);
    torso.add(hip);
    legs.push(hip);
  }

  // soft contact shadow so the dog reads as planted on the snow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.62),
    new THREE.MeshBasicMaterial({
      map: softShadowTexture(),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.012;
  group.add(shadow);

  // generous invisible tap target (opacity 0 but raycastable)
  const hitMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.3, 8, 6),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
  );
  hitMesh.position.y = 0.32;
  group.add(hitMesh);

  // bark cue: expanding ring pulse at the head (robust across renderers)
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.05, 0.075, 28),
    new THREE.MeshBasicMaterial({
      color: 0xfff3d6,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  ring.visible = false;
  group.add(ring);

  // ---- behavior state machine ----
  // The dog trots along a ring around the tree (3.4-5.2 m), confined to the
  // angular sector opposite the snow-message wedge. Following the arc (never
  // a chord) means it can't cut across the message, the gifts or the tree.
  // ---- full-body footprint checks ----
  // This scene has no physics engine: nothing collides physically, so the
  // only clipping possible is visual overlap. Placement, poses and spawn are
  // validated against an oriented box spanning chest-to-rear paws (not a
  // center point — the seated hips extend backward out of it), against gift
  // footprints padded by a margin. Detail meshes stay non-collidable: the
  // invisible tap proxy is the only raycast target.
  const DOG_HALF_LEN = 0.48; // world units, group scale included
  const DOG_HALF_W = 0.22;
  const GIFT_HALF = 0.3; // gift box half-extent, padded
  const obstacles = giftSpots.map((s) => ({
    x: s.x,
    z: s.z,
    hx: GIFT_HALF,
    hz: GIFT_HALF,
  }));
  const footprintHits = (
    x: number,
    z: number,
    yaw0: number,
    pad: number,
  ): boolean => {
    const fx = Math.sin(yaw0);
    const fz = Math.cos(yaw0);
    const hl = DOG_HALF_LEN + pad;
    const hw = DOG_HALF_W + pad;
    // torso center sits slightly behind the root: chest reaches further
    const cx = x - fx * 0.08;
    const cz = z - fz * 0.08;
    const axes: Array<[number, number]> = [
      [1, 0],
      [0, 1],
      [fx, fz],
      [fz, -fx],
    ];
    for (const o of obstacles) {
      const dx = cx - o.x;
      const dz = cz - o.z;
      let hit = true;
      // separating-axis test over both boxes' axes
      for (const [nx, nz] of axes) {
        const rDog =
          hl * Math.abs(fx * nx + fz * nz) + hw * Math.abs(fz * nx - fx * nz);
        const rBox = o.hx * Math.abs(nx) + o.hz * Math.abs(nz);
        if (Math.abs(dx * nx + dz * nz) >= rDog + rBox) {
          hit = false;
          break;
        }
      }
      if (hit) return true;
    }
    return false;
  };
  const giftOuter = giftSpots.reduce(
    (m, s) => Math.max(m, Math.hypot(s.x, s.z)),
    0,
  );
  // radial clearance padded by the dog's half width plus the gift footprint:
  // a narrow agent radius would let the body length clip the gift cluster
  const ANNULUS_IN = Math.max(3.8, giftOuter + GIFT_HALF + DOG_HALF_W + 0.2);
  const ANNULUS_OUT = 5.2;
  const RUN_SPEED = 2.1;
  const WALK_SPEED = 1.3;
  // azimuth wedge occupied by the message; the dog's sector is its complement
  const WEDGE_START = 1.6;
  const WEDGE_END = Math.PI * 2 - 0.35;
  // radius at which the dog parks to watch the message being written — just
  // outside its own exclusion wedge, close enough to read the letters
  const OBSERVE_R = 4.4;

  let state: State = 'run';
  let stateTime = 0;
  let stateDuration = 0;
  const target = new THREE.Vector3(4, 0, 0);
  let giftSpot: THREE.Vector3 | null = null;
  let yaw = 0;
  let bank = 0;
  let audioCtx: AudioContext | null = null;
  let theta = 2.6;
  let thetaTarget = 2.6;
  let ringR = 4.6;
  let ringTarget = 4.6;
  let dirSign = 1;
  // ---- message-watching behavior ----
  const attentionTip = new THREE.Vector3();
  let attentionActive = false;

  const rand = (a: number, b: number): number => a + Math.random() * (b - a);

  const normAngle = (a: number): number => {
    let x = a;
    while (x > Math.PI) x -= Math.PI * 2;
    while (x < -Math.PI) x += Math.PI * 2;
    return x;
  };

  const pickRunTarget = (): void => {
    thetaTarget = rand(WEDGE_START, WEDGE_END);
    ringTarget = rand(ANNULUS_IN, ANNULUS_OUT);
    // travel the direct in-sector arc: wrapping the long way round would
    // sweep the dog straight through the message wedge
    dirSign = thetaTarget >= theta ? 1 : -1;
  };
  pickRunTarget();
  // spawn/placement check: nudge the ring outward until the footprint clears
  // the gift footprints, so the dog never spawns halfway into one
  {
    const yaw0 = Math.atan2(-Math.sin(theta) * dirSign, Math.cos(theta) * dirSign);
    let guard = 0;
    while (
      ringTarget < ANNULUS_OUT + 1.5 &&
      footprintHits(
        Math.cos(theta) * ringTarget,
        Math.sin(theta) * ringTarget,
        yaw0,
        0.15,
      ) &&
      guard++ < 24
    )
      ringTarget += 0.15;
    ringR = ringTarget;
  }

  const begin = (next: State, duration: number): void => {
    state = next;
    stateTime = 0;
    stateDuration = duration;
  };

  // Park at the edge of the message wedge nearest the pen tip, then pivot and
  // watch the letters appear. Travel stays on the ring arc so the dog never
  // cuts across the decal, the gifts or the tree.
  const startWatchApproach = (): void => {
    // re-sync arc coordinates from wherever the dog currently stands
    theta = Math.atan2(group.position.z, group.position.x);
    ringR = Math.hypot(group.position.x, group.position.z);
    let tipAz = Math.atan2(attentionTip.z, attentionTip.x);
    if (tipAz < 0) tipAz += Math.PI * 2;
    const dLo = Math.abs(normAngle(tipAz - WEDGE_START));
    const dHi = Math.abs(normAngle(tipAz - WEDGE_END));
    const watchTheta = dLo <= dHi ? WEDGE_START + 0.15 : WEDGE_END - 0.15;
    let tw = watchTheta;
    while (tw - theta > Math.PI) tw -= Math.PI * 2;
    while (theta - tw > Math.PI) tw += Math.PI * 2;
    thetaTarget = tw;
    dirSign = tw >= theta ? 1 : -1;
    ringTarget = OBSERVE_R;
    begin('go-watch', 30);
  };

  const setAttention = (tip: THREE.Vector3 | null): void => {
    if (tip === null) {
      attentionActive = false;
      return;
    }
    attentionTip.copy(tip);
    if (!attentionActive) {
      attentionActive = true;
      if (
        state !== 'go-watch' &&
        state !== 'watch' &&
        state !== 'admire' &&
        state !== 'bark'
      ) {
        startWatchApproach();
      }
    }
  };

  // Real bark clips (waveform-split from one recording), lazy-decoded on first tap.
  const BARK_URLS = [bark1Url, bark2Url, bark3Url, bark4Url, bark5Url, bark6Url, bark7Url];
  let barkBuffers: AudioBuffer[] | null = null;
  let lastBarkIdx = -1;

  const synthBark = (ctx: AudioContext): void => {
    for (let i = 0; i < 2; i++) {
      const t0 = ctx.currentTime + i * 0.16;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(300, t0);
      osc.frequency.exponentialRampToValueAtTime(150, t0 + 0.12);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 620;
      filter.Q.value = 1.4;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.22, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.16);
    }
  };

  // Resolves with the played clip's duration; 0 means the synth fallback ran
  // (or audio is unavailable entirely) and the caller keeps its default pose time.
  const playBark = async (): Promise<number> => {
    try {
      audioCtx ??= new AudioContext();
      if (audioCtx.state === 'suspended') void audioCtx.resume();
      const ctx = audioCtx;
      const load = async (): Promise<AudioBuffer[]> => {
        if (barkBuffers) return barkBuffers;
        barkBuffers = await Promise.all(
          BARK_URLS.map(async (url) => {
            const res = await fetch(url);
            if (!res.ok) throw new Error(`bark sample ${res.status}`);
            return ctx.decodeAudioData(await res.arrayBuffer());
          }),
        );
        return barkBuffers;
      };
      let buffers: AudioBuffer[];
      try {
        buffers = await load();
      } catch {
        synthBark(ctx); // samples unreachable — keep the old synth bark audible
        return 0;
      }
      let idx = Math.floor(Math.random() * buffers.length);
      if (idx === lastBarkIdx) idx = (idx + 1) % buffers.length; // never repeat twice in a row
      lastBarkIdx = idx;
      const buf = buffers[idx];
      if (!buf) return 0;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.value = 0.85;
      src.connect(gain).connect(ctx.destination);
      src.start();
      return buf.duration;
    } catch {
      // audio unavailable (e.g. blocked autoplay) — bark stays visual
      return 0;
    }
  };

  const bark = (): void => {
    begin('bark', 0.9);
    ring.visible = true;
    void playBark().then((dur) => {
      // hold the barking pose as long as the chosen clip actually runs
      if (dur > 0 && state === 'bark') begin('bark', Math.min(dur + 0.15, 2.8));
    });
  };

  const arriveThenDecide = (): void => {
    // mid-write? abandon the random decision and go watch the message
    if (attentionActive) {
      startWatchApproach();
      return;
    }
    const roll = Math.random();
    // seated/lying silhouettes extend backward out of the standing footprint:
    // validate the padded box before posing, and step the root (away from
    // whatever is in front first) instead of pushing hips into a gift
    const seat = (): boolean => {
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      const clear = (px: number, pz: number): boolean =>
        !footprintHits(px, pz, yaw, 0.15);
      if (clear(group.position.x, group.position.z)) return true;
      for (const s of [-0.15, -0.3, 0.15, 0.3]) {
        if (clear(group.position.x + fx * s, group.position.z + fz * s)) {
          group.position.x += fx * s;
          group.position.z += fz * s;
          return true;
        }
      }
      return false;
    };
    if (roll < 0.26) {
      if (seat()) begin('sit', rand(3, 5));
      else {
        pickRunTarget();
        begin('run', 12);
      }
    } else if (roll < 0.46) {
      if (seat()) begin('lie', rand(3, 6));
      else {
        pickRunTarget();
        begin('run', 12);
      }
    } else if (roll < 0.64 && giftSpots.length > 0) {
      giftSpot = giftSpots[Math.floor(Math.random() * giftSpots.length)]!.clone();
      // approach from outside the gift ring, stopping short: snout at the
      // gift, body clear of its footprint
      const outward = giftSpot.clone().setY(0).normalize().multiplyScalar(0.8);
      target.copy(giftSpot).add(outward);
      begin('walk-gift', 8);
    } else if (roll < 0.82) {
      if (seat()) begin('bow', rand(1.2, 1.8));
      else {
        pickRunTarget();
        begin('run', 12);
      }
    } else {
      pickRunTarget();
      begin('run', 12);
    }
  };

  const moveRun = (dt: number, speed: number): boolean => {
    // advance along the ring arc, easing the radius toward the target ring
    const w = speed / Math.max(2, ringR);
    theta += dirSign * w * dt;
    ringR += (ringTarget - ringR) * Math.min(1, dt * 2);
    group.position.set(Math.cos(theta) * ringR, 0, Math.sin(theta) * ringR);
    const desiredYaw = Math.atan2(
      -Math.sin(theta) * dirSign,
      Math.cos(theta) * dirSign,
    );
    const delta = normAngle(desiredYaw - yaw);
    yaw += delta * Math.min(1, dt * 6);
    bank +=
      (THREE.MathUtils.clamp(delta * 1.2, -0.25, 0.25) - bank) *
      Math.min(1, dt * 6);
    group.rotation.y = yaw;
    const remaining =
      dirSign > 0
        ? normAngle(thetaTarget - theta)
        : normAngle(theta - thetaTarget);
    return remaining < 0.12;
  };

  const moveToward = (dt: number, speed: number): boolean => {
    const to = target.clone().sub(group.position);
    to.y = 0;
    const dist = to.length();
    if (dist < 0.12) return true;
    to.normalize();
    const desiredYaw = Math.atan2(to.x, to.z);
    let delta = desiredYaw - yaw;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    yaw += delta * Math.min(1, dt * 6);
    bank += (THREE.MathUtils.clamp(delta * 1.2, -0.25, 0.25) - bank) * Math.min(1, dt * 6);
    group.rotation.y = yaw;
    group.position.addScaledVector(to, speed * dt);
    return false;
  };

  const headWorld = new THREE.Vector3();
  const attnTo = new THREE.Vector3();

  const update = (dt: number, elapsed: number): void => {
    stateTime += dt;
    const t = elapsed;

    // safety net: attention turned on while barking or mid-pose — drop it all
    // and head for the message edge once the current beat allows
    if (
      attentionActive &&
      state !== 'go-watch' &&
      state !== 'watch' &&
      state !== 'admire' &&
      state !== 'bark'
    ) {
      startWatchApproach();
    }

    // pose targets per state, smoothed
    let torsoY = 0.19;
    let torsoPitch = 0;
    let headPitch = 0;
    let headYaw = 0;
    let legSwing = 0;
    let legPose: 'swing' | 'sit' | 'lie' | 'bow' = 'swing';
    let tailSpeed = 6;
    let tailAmp = 0.5;

    if (state === 'run') {
      const arrived = moveRun(dt, RUN_SPEED);
      legSwing = Math.sin(t * 14) * 0.7;
      torsoY = 0.3 + Math.abs(Math.sin(t * 14)) * 0.035;
      headPitch = Math.sin(t * 14) * 0.06;
      tailSpeed = 9;
      tailAmp = 0.6;
      if (arrived) arriveThenDecide();
    } else if (state === 'walk-gift') {
      const arrived = moveToward(dt, WALK_SPEED);
      legSwing = Math.sin(t * 14) * 0.7;
      torsoY = 0.3 + Math.abs(Math.sin(t * 14)) * 0.035;
      headPitch = Math.sin(t * 14) * 0.06;
      tailSpeed = 9;
      tailAmp = 0.6;
      if (arrived) begin('sniff', rand(3, 4.5));
    } else if (state === 'sit') {
      torsoPitch = -0.45;
      torsoY = 0.22;
      legPose = 'sit';
      headPitch = -0.15;
      tailSpeed = 4;
      tailAmp = 0.35;
      if (stateTime > stateDuration) arriveThenDecide();
    } else if (state === 'lie') {
      torsoY = 0.15;
      legPose = 'lie';
      headPitch = 0.05;
      tailSpeed = 2.5;
      tailAmp = 0.25;
      if (stateTime > stateDuration) arriveThenDecide();
    } else if (state === 'bow') {
      // play bow: fronts down, rear up, tail going wild
      torsoPitch = 0.5;
      torsoY = 0.28;
      legPose = 'bow';
      headPitch = -0.3;
      tailSpeed = 14;
      tailAmp = 0.7;
      if (stateTime > stateDuration) {
        pickRunTarget();
        begin('run', 12);
      }
    } else if (state === 'sniff') {
      headPitch = 0.85 + Math.sin(t * 9) * 0.12;
      headYaw = Math.sin(t * 3.1) * 0.25;
      tailSpeed = 6;
      tailAmp = 0.45;
      if (stateTime > stateDuration) {
        giftSpot = null;
        // re-sync the arc from wherever the sniff left the dog
        theta = Math.atan2(group.position.z, group.position.x);
        ringR = Math.hypot(group.position.x, group.position.z);
        pickRunTarget();
        begin('run', 12);
      }
    } else if (state === 'bark') {
      headPitch = -0.35;
      torsoY = 0.3 + Math.sin(Math.min(1, stateTime / 0.5) * Math.PI) * 0.05;
      tailSpeed = 12;
      tailAmp = 0.7;
      if (stateTime > stateDuration) {
        ring.visible = false;
        arriveThenDecide();
      }
    } else if (state === 'go-watch') {
      // trotting to the message edge — normal run pose, slightly more eager
      const arrived = moveRun(dt, RUN_SPEED * 1.1);
      legSwing = Math.sin(t * 14) * 0.7;
      torsoY = 0.3 + Math.abs(Math.sin(t * 14)) * 0.035;
      headPitch = Math.sin(t * 14) * 0.06;
      tailSpeed = 10;
      tailAmp = 0.6;
      if (arrived || stateTime > stateDuration) begin('watch', 999);
    } else if (state === 'watch') {
      // planted at the wedge edge, whole body pivoted toward the pen tip,
      // nose aimed down at the letters as they appear
      const to = attnTo.copy(attentionTip).sub(group.position);
      to.y = 0;
      const hd = Math.max(0.6, to.length());
      const desiredYaw = Math.atan2(to.x, to.z);
      const delta = normAngle(desiredYaw - yaw);
      yaw += delta * Math.min(1, dt * 2.5);
      bank += (0 - bank) * Math.min(1, dt * 4);
      group.rotation.y = yaw;
      torsoPitch = -0.5;
      torsoY = 0.27;
      legPose = 'sit';
      headPitch =
        THREE.MathUtils.clamp(Math.atan2(0.42, hd), 0.15, 0.75) +
        Math.sin(t * 2.2) * 0.03;
      headYaw = Math.sin(t * 3.1) * 0.06;
      tailSpeed = 13;
      tailAmp = 0.72;
      if (!attentionActive && stateTime > 1.2) begin('admire', rand(2.5, 4));
    } else if (state === 'admire') {
      // the message is finished: sit looking it over, then move on
      const to = attnTo.copy(attentionTip).sub(group.position);
      to.y = 0;
      const desiredYaw = Math.atan2(to.x, to.z);
      const delta = normAngle(desiredYaw - yaw);
      yaw += delta * Math.min(1, dt * 2);
      bank += (0 - bank) * Math.min(1, dt * 4);
      group.rotation.y = yaw;
      torsoPitch = -0.42;
      torsoY = 0.26;
      legPose = 'sit';
      headPitch = 0.3 + Math.sin(t * 1.7) * 0.06;
      tailSpeed = 8;
      tailAmp = 0.55;
      if (stateTime > stateDuration) {
        if (Math.random() < 0.5) {
          // play bow at the finished message — "what did YOU write all this?"
          begin('bow', 1.5);
        } else {
          theta = Math.atan2(group.position.z, group.position.x);
          ringR = Math.hypot(group.position.x, group.position.z);
          pickRunTarget();
          begin('run', 12);
        }
      }
    }

    // apply smoothed pose
    const k = Math.min(1, dt * 10);
    torso.position.y += (torsoY - torso.position.y) * k;
    torso.rotation.x += (torsoPitch - torso.rotation.x) * k;
    head.rotation.x += (headPitch - head.rotation.x) * k;
    head.rotation.y += (headYaw - head.rotation.y) * k;
    // curious head tilt at rest, happy wiggle while sitting or watching
    const headTilt =
      state === 'sit' ||
      state === 'sniff' ||
      state === 'bow' ||
      state === 'watch' ||
      state === 'admire'
        ? 0.22
        : Math.sin(t * 0.8) * 0.08;
    head.rotation.z += (headTilt - head.rotation.z) * k;
    const wiggle =
      state === 'sit'
        ? Math.sin(t * 5) * 0.06
        : state === 'watch'
          ? Math.sin(t * 7) * 0.05
          : 0;
    torso.rotation.y += (wiggle - torso.rotation.y) * k;

    for (let i = 0; i < legs.length; i++) {
      const swing = i % 2 === 0 ? legSwing : -legSwing;
      // sit: fronts vertical, hinds folded with paws flat on the snow in
      // front (a deep fold would bury the paws inside the torso). lie: all
      // legs splayed out to the sides so paws stay visible on the snow.
      // bow: hinds reach back-down to the ground.
      const side = i % 2 === 0 ? 1 : -1;
      let targetRotX = 0;
      let targetRotZ = 0;
      if (legPose === 'swing') targetRotX = swing;
      // sit: fronts cancel the torso pitch to stand world-vertical on the
      // snow; hinds fold to ~-0.95 world so paws rest flat under the belly
      else if (legPose === 'sit') targetRotX = i < 2 ? 0.45 : -0.5;
      else if (legPose === 'bow') targetRotX = i < 2 ? 0 : 0.5;
      else targetRotZ = side * 1.45;
      legs[i]!.rotation.x += (targetRotX - legs[i]!.rotation.x) * k;
      legs[i]!.rotation.z += (targetRotZ - legs[i]!.rotation.z) * k;
    }
    group.rotation.z += (bank - group.rotation.z) * k;
    const earTarget =
      state === 'run' || state === 'walk-gift' || state === 'go-watch'
        ? Math.sin(t * 14 - 0.7) * 0.3
        : state === 'watch'
          ? -0.28 // ears perk forward while watching the writing
          : 0;
    for (const e of ears) e.rotation.x += (earTarget - e.rotation.x) * k;
    nose.scale.setScalar(
      state === 'sniff' || state === 'watch'
        ? 1 + Math.sin(t * 12) * 0.18
        : 1,
    );
    tail.rotation.x = -0.6 + Math.sin(t * tailSpeed) * tailAmp * 0.4;
    tail.rotation.z = Math.sin(t * tailSpeed) * tailAmp;

    if (ring.visible) {
      head.getWorldPosition(headWorld);
      ring.position.set(headWorld.x - group.position.x, headWorld.y - group.position.y + 0.05, headWorld.z - group.position.z);
      ring.lookAt(camera.position);
      const pulse = 1 + stateTime * 3.5;
      ring.scale.setScalar(pulse);
      (ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.85 * (1 - stateTime / 0.9));
    }

    // follow the planet's curve so the paws stay in the snow
    group.position.y = surfaceY(group.position.x, group.position.z);
  };

  const hitTest = (raycaster: THREE.Raycaster): number | null => {
    const hits = raycaster.intersectObject(group, true);
    return hits.length > 0 ? hits[0]!.distance : null;
  };

  return { group, update, bark, isBarking: () => ring.visible, hitTest, getState: () => state, setAttention };
}