import * as THREE from 'three';
import { surfaceY } from './planet';
import bark1Url from './assets/barks/bark1.ogg';
import bark2Url from './assets/barks/bark2.ogg';
import bark3Url from './assets/barks/bark3.ogg';
import bark4Url from './assets/barks/bark4.ogg';
import bark5Url from './assets/barks/bark5.ogg';
import bark6Url from './assets/barks/bark6.ogg';
import bark7Url from './assets/barks/bark7.ogg';

export interface Dog {
  group: THREE.Group;
  update(dt: number, elapsed: number): void;
  bark(): void;
  isBarking(): boolean;
  hitTest(raycaster: THREE.Raycaster): number | null;
}

type State = 'run' | 'sit' | 'lie' | 'walk-gift' | 'sniff' | 'bow' | 'bark';

// warmer, creamier coat — soft tones read cuter under cool night light
const BROWN = 0x96663c;
const DARK_BROWN = 0x74492a;
const TAN = 0xd9b98c;

function furPuff(radius: number, color: number): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 10, 8),
    new THREE.MeshLambertMaterial({ color, flatShading: true }),
  );
}

export function createDog(giftSpots: THREE.Vector3[], camera: THREE.Camera): Dog {
  const group = new THREE.Group();
  // toy-bred-up: reads clearly against the tree from every vantage
  group.scale.setScalar(1.4);

  const bodyMat = new THREE.MeshLambertMaterial({ color: BROWN });
  const tanMat = new THREE.MeshLambertMaterial({ color: TAN });
  const darkMat = new THREE.MeshLambertMaterial({ color: DARK_BROWN });

  // torso: capsule along Z plus curly-fur puffs for the cavoodle cut
  const torso = new THREE.Group();
  // longer, slimmer torso reads as a dog rather than a plush bear
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.26, 6, 10), bodyMat);
  body.rotation.x = Math.PI / 2;
  torso.add(body);
  const puffSpots: Array<[number, number, number, number]> = [
    [0.07, 0.02, -0.08, 0.06],
    [-0.07, 0.02, -0.08, 0.06],
    [0.07, 0.02, 0.06, 0.06],
    [-0.07, 0.02, 0.06, 0.06],
    [0, -0.05, -0.02, 0.06],
    [0.06, 0.0, -0.16, 0.065],
    [-0.06, 0.0, -0.16, 0.065],
    [0, 0.03, 0.14, 0.055],
  ];
  for (const [x, y, z, r] of puffSpots) {
    const puff = furPuff(r, BROWN);
    puff.position.set(x, y, z);
    torso.add(puff);
  }
  const chest = furPuff(0.055, TAN);
  chest.position.set(0, -0.02, 0.2);
  torso.add(chest);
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
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), darkMat);
  nose.position.set(0, 0.0, 0.17);
  head.add(nose);
  const ears: THREE.Mesh[] = [];
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const side of [-1, 1]) {
    const ear = furPuff(0.045, DARK_BROWN);
    ear.scale.set(0.45, 1.7, 0.8);
    ear.position.set(side * 0.082, -0.045, -0.02);
    head.add(ear);
    ears.push(ear);
    // big glossy eyes with a highlight glint — the main cuteness lever
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), darkMat);
    eye.position.set(side * 0.04, 0.025, 0.075);
    head.add(eye);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 5), glintMat);
    glint.position.set(side * 0.032, 0.035, 0.088);
    head.add(glint);
  }
  // slight head oversize keeps it charming without plush-toy roundness
  head.scale.setScalar(1.1);
  const topknot = furPuff(0.04, BROWN);
  topknot.position.set(0, 0.085, -0.03);
  head.add(topknot);
  head.position.set(0, 0.12, 0.22);
  torso.add(head);

  // tail: set low at the rear, angled up — a dog tail, not a bear nub
  const tail = new THREE.Group();
  const tailBase = furPuff(0.04, BROWN);
  tailBase.position.set(0, 0.0, 0.02);
  tail.add(tailBase);
  const tailMesh = furPuff(0.035, BROWN);
  tailMesh.position.y = 0.06;
  tail.add(tailMesh);
  const tailPom = furPuff(0.028, TAN);
  tailPom.position.y = 0.12;
  tail.add(tailPom);
  tail.position.set(0, 0.05, -0.21);
  tail.rotation.x = -0.4;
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
    new THREE.CircleGeometry(0.22, 20),
    new THREE.MeshBasicMaterial({
      color: 0x101a2e,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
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
  const ANNULUS_IN = 3.8;
  const ANNULUS_OUT = 5.2;
  const RUN_SPEED = 2.1;
  const WALK_SPEED = 1.3;
  // azimuth wedge occupied by the message; the dog's sector is its complement
  const WEDGE_START = 1.6;
  const WEDGE_END = Math.PI * 2 - 0.35;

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
    dirSign = Math.random() < 0.5 ? -1 : 1;
    // put the target ahead along the travel direction so the arc runs forward
    if (dirSign > 0 && normAngle(thetaTarget - theta) < 0) {
      thetaTarget += Math.PI * 2;
    } else if (dirSign < 0 && normAngle(theta - thetaTarget) < 0) {
      thetaTarget -= Math.PI * 2;
    }
  };
  pickRunTarget();

  const begin = (next: State, duration: number): void => {
    state = next;
    stateTime = 0;
    stateDuration = duration;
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
    const roll = Math.random();
    if (roll < 0.26) begin('sit', rand(3, 5));
    else if (roll < 0.46) begin('lie', rand(3, 6));
    else if (roll < 0.64 && giftSpots.length > 0) {
      giftSpot = giftSpots[Math.floor(Math.random() * giftSpots.length)]!.clone();
      // approach from outside the gift ring
      const outward = giftSpot.clone().setY(0).normalize().multiplyScalar(0.55);
      target.copy(giftSpot).add(outward);
      begin('walk-gift', 8);
    } else if (roll < 0.82) begin('bow', rand(1.2, 1.8));
    else {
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

  const update = (dt: number, elapsed: number): void => {
    stateTime += dt;
    const t = elapsed;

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
      torsoY = 0.26;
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
    }

    // apply smoothed pose
    const k = Math.min(1, dt * 10);
    torso.position.y += (torsoY - torso.position.y) * k;
    torso.rotation.x += (torsoPitch - torso.rotation.x) * k;
    head.rotation.x += (headPitch - head.rotation.x) * k;
    head.rotation.y += (headYaw - head.rotation.y) * k;
    // curious head tilt at rest, happy wiggle while sitting
    const headTilt =
      state === 'sit' || state === 'sniff' || state === 'bow'
        ? 0.22
        : Math.sin(t * 0.8) * 0.08;
    head.rotation.z += (headTilt - head.rotation.z) * k;
    const wiggle = state === 'sit' ? Math.sin(t * 5) * 0.06 : 0;
    torso.rotation.y += (wiggle - torso.rotation.y) * k;

    for (let i = 0; i < legs.length; i++) {
      const swing = i % 2 === 0 ? legSwing : -legSwing;
      // sit: fronts stay vertical, hinds fold under; lie: all legs splayed flat
      const targetRot =
        legPose === 'swing'
          ? swing
          : legPose === 'sit'
            ? i < 2
              ? 0
              : -1.9
            : legPose === 'bow'
              ? i < 2
                ? 0
                : -0.6
              : i < 2
                ? 1.5
                : -1.5;
      legs[i]!.rotation.x += (targetRot - legs[i]!.rotation.x) * k;
    }
    group.rotation.z += (bank - group.rotation.z) * k;
    const earTarget =
      state === 'run' || state === 'walk-gift' ? Math.sin(t * 14 - 0.7) * 0.3 : 0;
    for (const e of ears) e.rotation.x += (earTarget - e.rotation.x) * k;
    nose.scale.setScalar(state === 'sniff' ? 1 + Math.sin(t * 12) * 0.18 : 1);
    tail.rotation.x = -0.4 + Math.sin(t * tailSpeed) * tailAmp * 0.4;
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

  return { group, update, bark, isBarking: () => ring.visible, hitTest };
}