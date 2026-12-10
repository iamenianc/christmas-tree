import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceY } from './planet';
import { softShadowTexture, glowTexture as softGlowTexture, woolBumpTexture } from './textures';

/**
 * A red-nosed reindeer that prances in a wide circle right at the snow rim,
 * close to the glass. Fully procedural: capsule torso with fur ruff, tapered
 * limbs with dark stockings and hooves, merged-geometry branching antlers,
 * big glossy eyes, and one emissive nose that pulses and lights the snow.
 * The gait is stotting / pronking — the bouncing bound real deer do: all
 * four legs land stacked and drive the body off the ground in an airborne
 * arc with legs tucked under an arched back, then land and push off again,
 * with the push pulsing forward speed. Twitching ears and a wagging tail
 * ride on top. Movement follows the planet's curvature via surfaceY.
 */

export interface Reindeer {
  group: THREE.Group;
  update(dt: number, elapsed: number): void;
}

// warm chestnut coat, cream underside, dark stockings, bone antlers
const COAT = 0x7d4f2a;
const COAT_DARK = 0x573819;
const CREAM = 0xe9dcc0;
const HOOF = 0x2c1f16;
const ANTLER = 0xd8cbaf;
const NOSE_RED = 0xe01f14;

// prance ring: just inside the glass rim (DOME_R = 40)
const RING_R = 36.5;
const SPEED = 2.7; // mean m/s along the ring (pulsed by the hop cycle)
const HOP_W = 12.6; // ~2 hops/s — stotting cadence
const STANCE = 0.42; // fraction of the hop cycle spent on the ground
const HOP_LIFT = 0.24; // airborne arc height
const BANK = 0.055; // lean into the circle

function limb(
  a: THREE.Vector3,
  b: THREE.Vector3,
  r1: number,
  r2: number,
): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(r2, r1, len, 6);
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const q = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.normalize(),
  );
  geo.applyMatrix4(new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
  return geo;
}

/** One branching antler built from tapered segments, merged into one mesh. */
function antlerGeometry(side: 1 | -1): THREE.BufferGeometry {
  const s = side;
  const v = (x: number, y: number, z: number): THREE.Vector3 =>
    new THREE.Vector3(s * x, y, z);
  const parts: THREE.BufferGeometry[] = [];
  // main beam: sweeps up and back, crown kicks forward
  const beam = [
    v(0.085, 0.09, -0.03),
    v(0.15, 0.28, -0.12),
    v(0.19, 0.5, -0.17),
    v(0.15, 0.7, -0.09),
    v(0.1, 0.84, 0.03),
  ];
  const radii = [0.034, 0.03, 0.026, 0.02, 0.012];
  for (let i = 0; i < beam.length - 1; i++) {
    parts.push(limb(beam[i]!, beam[i + 1]!, radii[i]!, radii[i + 1]!));
  }
  // brow tine juts forward near the base
  parts.push(limb(v(0.11, 0.16, -0.07), v(0.21, 0.21, 0.13), 0.02, 0.007));
  // middle tine sweeps out
  parts.push(limb(v(0.16, 0.33, -0.13), v(0.28, 0.44, 0.01), 0.017, 0.006));
  // crown fork: three points
  parts.push(limb(beam[2]!, v(0.31, 0.62, -0.23), 0.014, 0.005));
  parts.push(limb(beam[3]!, v(0.21, 0.8, -0.15), 0.013, 0.005));
  parts.push(limb(beam[4]!, v(0.04, 0.93, 0.07), 0.011, 0.004));
  const merged = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  return merged;
}

function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,90,70,0.9)');
  g.addColorStop(0.35, 'rgba(255,50,35,0.45)');
  g.addColorStop(1, 'rgba(255,40,25,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

interface Leg {
  root: THREE.Group;
  knee: THREE.Group;
  baseX: number;
}

function makeLeg(
  parent: THREE.Group,
  x: number,
  z: number,
  upperLen: number,
  lowerLen: number,
  coatMat: THREE.Material,
  darkMat: THREE.Material,
  hoofMat: THREE.Material,
  haunch: boolean,
): Leg {
  const root = new THREE.Group();
  root.position.set(x, 0.52, z);
  if (haunch) {
    // muscle mass over the hip so the rear leg doesn't read as a stick
    const muscle = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), coatMat);
    muscle.position.set(x > 0 ? 0.02 : -0.02, 0.06, -0.03);
    muscle.scale.set(0.9, 1.15, 1.1);
    root.add(muscle);
  }
  const upper = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.058, upperLen, 8),
    coatMat,
  );
  upper.position.y = -upperLen / 2;
  root.add(upper);
  const knee = new THREE.Group();
  knee.position.y = -upperLen;
  const lower = new THREE.Mesh(
    new THREE.CylinderGeometry(0.034, 0.04, lowerLen, 8),
    darkMat,
  );
  lower.position.y = -lowerLen / 2;
  knee.add(lower);
  const hoof = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.052, 0.06, 8),
    hoofMat,
  );
  hoof.position.y = -lowerLen - 0.03;
  knee.add(hoof);
  root.add(knee);
  parent.add(root);
  return { root, knee, baseX: x };
}

export function createReindeer(): Reindeer {
  const group = new THREE.Group();

  const coatTex = woolBumpTexture();
  coatTex.repeat.set(3, 3);
  const coatMat = new THREE.MeshLambertMaterial({
    color: COAT,
    bumpMap: coatTex,
    bumpScale: 0.014,
  });
  const darkMat = new THREE.MeshLambertMaterial({ color: COAT_DARK });
  const creamMat = new THREE.MeshLambertMaterial({ color: CREAM });
  const hoofMat = new THREE.MeshLambertMaterial({ color: HOOF });

  // body group carries the bounce/pitch so the legs stay planted
  const body = new THREE.Group();
  group.add(body);

  // torso: capsule along Z, belly and rump volumes for a real silhouette
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.72, 8, 14), coatMat);
  torso.rotation.x = Math.PI / 2;
  torso.position.y = 0.78;
  body.add(torso);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 10), creamMat);
  belly.scale.set(0.95, 0.72, 1.5);
  belly.position.set(0, 0.6, 0.02);
  body.add(belly);
  const rump = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 10), coatMat);
  rump.scale.set(0.95, 1.0, 1.0);
  rump.position.set(0, 0.8, -0.5);
  body.add(rump);
  // shoulder hump + dark dorsal stripe for detail at a glance
  const hump = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), coatMat);
  hump.scale.set(0.85, 0.75, 1.1);
  hump.position.set(0, 0.98, 0.36);
  body.add(hump);
  const stripe = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.85, 4, 8), darkMat);
  stripe.rotation.x = Math.PI / 2;
  stripe.position.set(0, 1.06, -0.05);
  stripe.scale.set(1, 1, 1);
  body.add(stripe);
  // chest ruff: cream fur puffs under the neck
  const ruffSpots: Array<[number, number, number, number]> = [
    [0, 0.72, 0.62, 0.13],
    [0.12, 0.66, 0.55, 0.1],
    [-0.12, 0.66, 0.55, 0.1],
    [0, 0.58, 0.5, 0.11],
  ];
  for (const [x, y, z, r] of ruffSpots) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 9, 7), creamMat);
    puff.position.set(x, y, z);
    puff.scale.set(1, 1.18, 0.72);
    body.add(puff);
  }

  // neck: angled capsule up-forward, cream throat
  const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.4, 6, 10), coatMat);
  neck.position.set(0, 1.12, 0.52);
  neck.rotation.x = 0.55;
  body.add(neck);
  const throat = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.3, 4, 8), creamMat);
  throat.position.set(0, 1.06, 0.6);
  throat.rotation.x = 0.55;
  body.add(throat);

  // head group: skull, muzzle, glowing red nose, eyes, ears, antlers
  const head = new THREE.Group();
  head.position.set(0, 1.42, 0.66);
  body.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), coatMat);
  skull.scale.set(0.85, 0.95, 1.1);
  head.add(skull);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), creamMat);
  muzzle.scale.set(0.75, 0.62, 1.5);
  muzzle.position.set(0, -0.05, 0.17);
  head.add(muzzle);
  // dark bridge down the muzzle
  const bridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.16, 4, 8), darkMat);
  bridge.rotation.x = Math.PI / 2 - 0.25;
  bridge.position.set(0, 0.02, 0.14);
  head.add(bridge);

  // the nose: emissive red sphere + additive glow + a real red light pool.
  // Emissive is driven high so the red pushes past the bloom threshold and
  // the nose genuinely glows; it is the one light source on this actor.
  const noseMat = new THREE.MeshPhysicalMaterial({
    color: NOSE_RED,
    emissive: NOSE_RED,
    emissiveIntensity: 2.4,
    roughness: 0.2,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
  });
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), noseMat);
  nose.position.set(0, -0.04, 0.31);
  head.add(nose);
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture(),
      color: 0xffffff,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  glow.scale.setScalar(0.5);
  glow.position.copy(nose.position);
  head.add(glow);
  // pushed ahead of the muzzle so the pool lands on the snow in front; any
  // closer and the red light stains the coat instead of the ground
  const noseLight = new THREE.PointLight(0xff2a1a, 1.5, 4.5, 2);
  noseLight.position.set(nose.position.x, nose.position.y, nose.position.z + 0.3);
  head.add(noseLight);

  // big glossy eyes with glints
  const eyeMat = new THREE.MeshPhysicalMaterial({
    color: 0x1a120c,
    roughness: 0.08,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  });
  // soft highlight under the bloom threshold — the nose is the only glow
  const glintMat = new THREE.MeshBasicMaterial({ color: 0x9fb2cc });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), eyeMat);
    eye.position.set(side * 0.1, 0.06, 0.12);
    head.add(eye);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 5), glintMat);
    glint.position.set(side * 0.088, 0.075, 0.14);
    head.add(glint);
  }

  // ears: outer coat, cream inner, twitch on a slow power-curve envelope
  const ears: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(side * 0.15, 0.14, -0.04);
    const outer = new THREE.Mesh(new THREE.SphereGeometry(0.09, 9, 7), coatMat);
    outer.scale.set(0.45, 1.0, 0.7);
    outer.rotation.z = side * -0.6;
    ear.add(outer);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), creamMat);
    inner.scale.set(0.4, 0.85, 0.6);
    inner.rotation.z = side * -0.6;
    inner.position.set(side * 0.015, 0.01, 0.02);
    ear.add(inner);
    head.add(ear);
    ears.push(ear);
  }

  // antlers: one merged geometry per side, flat-shaded bone
  const antlerMat = new THREE.MeshLambertMaterial({
    color: ANTLER,
    flatShading: true,
  });
  for (const side of [-1, 1] as const) {
    const antler = new THREE.Mesh(antlerGeometry(side), antlerMat);
    antler.position.set(0, 0.13, -0.02);
    head.add(antler);
  }
  // forelock tuft between the antlers
  const forelock = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), darkMat);
  forelock.scale.set(1.1, 0.8, 1.2);
  forelock.position.set(0, 0.15, 0.07);
  head.add(forelock);

  // cold-air breath: a few soft puffs cycling out of the muzzle
  const breathTex = softGlowTexture('rgba(245,248,255,0.8)', 'rgba(215,228,245,0.32)');
  const breaths: THREE.Sprite[] = [];
  for (let i = 0; i < 5; i++) {
    const puff = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: breathTex,
        transparent: true,
        depthWrite: false,
        opacity: 0,
      }),
    );
    head.add(puff);
    breaths.push(puff);
  }

  // tail: small cream puff, constant wag
  const tail = new THREE.Group();
  tail.position.set(0, 0.92, -0.76);
  const tailPuff = new THREE.Mesh(new THREE.SphereGeometry(0.08, 9, 7), creamMat);
  tail.add(tailPuff);
  body.add(tail);

  // legs: fronts at the shoulders, hinds under the rump; hoof bottoms at y=0
  const legs: Leg[] = [
    makeLeg(body, 0.17, 0.42, 0.26, 0.2, coatMat, darkMat, hoofMat, false), // FL
    makeLeg(body, -0.17, 0.42, 0.26, 0.2, coatMat, darkMat, hoofMat, false), // FR
    makeLeg(body, 0.18, -0.44, 0.24, 0.22, coatMat, darkMat, hoofMat, true), // RL
    makeLeg(body, -0.18, -0.44, 0.24, 0.22, coatMat, darkMat, hoofMat, true), // RR
  ];

  // contact shadow so it reads planted on the curved snow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 1.6),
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

  let angle = 1.1; // start somewhere along the ring
  let gait = 0;

  const update = (dt: number, elapsed: number): void => {
    // ---- stotting / pronking: a bouncing bound, not a trot ----
    // all four legs land together and drive the body off the ground; the
    // whole animal hangs in an arc, legs tucked under an arched back, then
    // lands stacked again. The push-off also pulses forward speed.
    gait += HOP_W * dt;
    const cyc = (gait % (Math.PI * 2)) / (Math.PI * 2);
    const stance = cyc < STANCE;
    const sp = stance ? cyc / STANCE : 0; // stance progress 0..1
    const f = stance ? 0 : (cyc - STANCE) / (1 - STANCE); // flight progress 0..1
    const push = stance ? Math.sin(sp * Math.PI) : 0; // thrust peaks mid-stance
    // airborne arc: 0 on the ground, peaks mid-flight
    const air = stance ? 0 : Math.sin(f * Math.PI);
    // landing soak ramps in over the first frames of stance so the body never
    // snaps between flight and ground contact
    const soak = stance ? Math.pow(1 - sp, 2) * Math.min(1, sp / 0.15) : 0;

    // prance ring: gentle radius wobble so the circle isn't mechanically exact
    const r =
      RING_R + Math.sin(elapsed * 0.23) * 0.8 + Math.sin(elapsed * 0.11 + 2.1) * 0.5;
    angle += ((SPEED * (0.8 + 0.45 * push + 0.12 * air)) / r) * dt;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    group.position.set(x, surfaceY(x, z), z);
    // face along the counter-clockwise tangent, lean into the turn
    group.rotation.y = Math.atan2(-Math.sin(angle), Math.cos(angle));
    group.rotation.z = BANK;

    // body: airborne arc, landing soak, nose lifts as the back arches
    body.position.y = -0.015 + HOP_LIFT * air - 0.05 * soak;
    body.rotation.x = -0.05 * air + 0.04 * soak;

    // leg sweeps are continuous across the stance/flight switch: stance
    // drives from planted-forward to driven-back, flight mirrors that arc
    // with the tuck folded on top, so nothing pops at the boundary
    const cosf = stance ? 0 : Math.cos(f * Math.PI);
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i]!;
      const front = i < 2;
      if (stance) {
        leg.root.rotation.x = front ? -0.18 + 0.36 * sp : 0.15 - 0.3 * sp;
        leg.knee.rotation.x = 0.3 * soak;
        leg.root.position.x = leg.baseX;
      } else {
        if (front) {
          leg.root.rotation.x = 0.18 * cosf - 0.28 * air;
          leg.knee.rotation.x = 1.4 * air;
        } else {
          leg.root.rotation.x = -0.15 * cosf + 0.3 * air;
          leg.knee.rotation.x = 1.15 * air;
        }
        leg.root.position.x = leg.baseX * (1 - 0.22 * air);
      }
    }

    // contact shadow shrinks and fades while the body is airborne
    shadow.scale.setScalar(1 - 0.22 * air);
    (shadow.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - 0.4 * air);

    // arched neck: crest lifts, head rides the hop, glancing around
    neck.rotation.x = 0.7 + 0.12 * air;
    head.rotation.x = -0.1 + 0.1 * air;
    head.rotation.y =
      0.28 * Math.sin(elapsed * 0.31) + 0.1 * Math.sin(elapsed * 0.83 + 1.7);

    // ears: pinned back by the wind, with occasional sharp twitches
    for (let i = 0; i < ears.length; i++) {
      const tw = Math.pow(Math.max(0, Math.sin(elapsed * 1.9 + i * 2.1)), 12);
      ears[i]!.rotation.x = -0.25 + 0.35 * tw;
      ears[i]!.rotation.z = (i === 0 ? 1 : -1) * 0.1 * Math.sin(elapsed * 26) * tw;
    }

    // tail flicks up on every bound
    tail.rotation.z = 0.4 * Math.sin(elapsed * 5.2);
    tail.rotation.x = -0.3 - 0.35 * air + 0.12 * Math.sin(elapsed * 5.2 + 1.1);

    // the nose pulses like a slow beacon — emissive stays high so the red
    // always reads as a glow, with a gentle breathe on top
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.3);
    noseMat.emissiveIntensity = 2.1 + 0.9 * pulse;
    glow.scale.setScalar(0.6 + 0.22 * pulse);
    noseLight.intensity = 1.2 + 0.8 * pulse;

    for (let i = 0; i < breaths.length; i++) {
      const bt = (elapsed * 0.45 + i / breaths.length) % 1;
      const puff = breaths[i]!;
      puff.position.set(
        Math.sin(i * 2.1 + elapsed * 0.8) * 0.03,
        -0.04 + bt * 0.2,
        0.34 + bt * 0.55,
      );
      puff.scale.setScalar(0.12 + bt * 0.45);
      (puff.material as THREE.SpriteMaterial).opacity =
        0.4 * Math.sin(Math.PI * bt);
    }
  };

  return { group, update };
}