import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceY } from './planet';
import { mulberry32, type TreeBuild } from './tree';
import {
  flareTexture,
  softShadowTexture,
  wrapTexture,
  type WrapStyle,
} from './textures';
import { conformedShadow } from './ground';

export interface DecorBuild {
  group: THREE.Group;
  giftSpots: THREE.Vector3[];
  update(elapsed: number, dt: number): void;
  open(gift: THREE.Group): void;
  hitGift(raycaster: THREE.Raycaster): { group: THREE.Group; dist: number } | null;
  hitBauble(raycaster: THREE.Raycaster): THREE.Group | null;
  bounceBauble(bauble: THREE.Group): void;
}

const ORNAMENT_COLORS = [0xc8102e, 0xe6b31e, 0xc9ccd6, 0x1e3a8a, 0xf3ead8, 0x8a1f3d];
const LIGHT_COLORS = [0xffdf9e, 0xffc466, 0xff9d5c, 0xfff3c4, 0xffe9b0];

// Dove parts are identical for every bird — share one instance of each instead
// of allocating 4 BufferGeometries per dove (each opened present releases ~2).
// Materials stay per-dove because opacity fades individually.
const DOVE_BODY_GEO = new THREE.SphereGeometry(0.06, 8, 6);
const DOVE_HEAD_GEO = new THREE.SphereGeometry(0.035, 8, 6);
const DOVE_WING_GEOS = [-1, 1].map((side) => {
  const wg = new THREE.BoxGeometry(0.16, 0.012, 0.08);
  wg.translate(side * 0.08, 0, 0);
  return wg;
});

function starShape(outer: number, inner: number, points = 5): THREE.Shape {
  const shape = new THREE.Shape();
  const step = Math.PI / points;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = i * step - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255, 214, 120, 0.6)');
  g.addColorStop(0.35, 'rgba(255, 190, 90, 0.25)');
  g.addColorStop(1, 'rgba(255, 180, 80, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGift(
  rand: () => number,
  w: number,
  h: number,
  d: number,
  body: number,
  ribbon: number,
): THREE.Group {
  const g = new THREE.Group();
  const styles: WrapStyle[] = ['stripes', 'dots', 'plaid', 'stars'];
  const style = styles[Math.floor(rand() * styles.length)]!;
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: wrapTexture(body, ribbon, style),
    roughness: 0.55,
    metalness: 0.02,
  });
  const boxGeo = new THREE.BoxGeometry(w, h, d);
  boxGeo.translate(0, h / 2, 0);
  g.add(new THREE.Mesh(boxGeo, bodyMat));

  const ribbonMat = new THREE.MeshPhysicalMaterial({
    color: ribbon,
    roughness: 0.3,
    metalness: 0.28,
    clearcoat: 0.35,
    clearcoatRoughness: 0.2,
    sheen: 0.5,
    sheenColor: new THREE.Color(ribbon),
  });
  // every ribbon part shares ribbonMat, so bake their transforms into one
  // merged geometry: identical look, one draw call instead of five per gift
  const ribbonParts: THREE.BufferGeometry[] = [];
  const stripA = new THREE.BoxGeometry(w * 0.16, h + 0.02, d + 0.02);
  stripA.translate(0, h / 2, 0);
  ribbonParts.push(stripA);
  const stripB = new THREE.BoxGeometry(w + 0.02, h + 0.02, d * 0.16);
  stripB.translate(0, h / 2, 0);
  ribbonParts.push(stripB);
  const minWD = Math.min(w, d);
  for (const side of [-1, 1]) {
    const loop = new THREE.TorusGeometry(minWD * 0.16, minWD * 0.05, 8, 16);
    loop.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(side * minWD * 0.14, h + 0.02, 0),
        new THREE.Quaternion().setFromEuler(
          new THREE.Euler(Math.PI / 2.4, -side * 0.4, 0),
        ),
        new THREE.Vector3(1, 1, 1),
      ),
    );
    ribbonParts.push(loop);
  }
  const knot = new THREE.SphereGeometry(minWD * 0.07, 10, 8);
  knot.translate(0, h + 0.02, 0);
  ribbonParts.push(knot);
  const ribbonGeo = mergeGeometries(ribbonParts);
  if (ribbonGeo) g.add(new THREE.Mesh(ribbonGeo, ribbonMat));

  g.rotation.y = rand() * Math.PI * 2;
  return g;
}

export function buildDecorations(tree: TreeBuild): DecorBuild {
  const rand = mulberry32(1225);
  const group = new THREE.Group();

  // ---- reflective ornaments on the outer branch surface ----
  const ornGeo = new THREE.SphereGeometry(1, 14, 12);
  const ornMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.12,
    metalness: 0.88,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.6,
  });
  const ornSlots: Array<{ y: number; angle: number; r: number; scale: number; color: number }> = [];
  for (const tier of tree.tiers) {
    const rows = 4;
    for (let r = 0; r < rows; r++) {
      const y = tier.yBase + 0.16 + (r / Math.max(1, rows - 1)) * (tier.height * 0.66);
      const surface = tree.radiusAt(y);
      const count = Math.max(5, Math.round(surface * 5));
      for (let c = 0; c < count; c++) {
        const angle = (c / count) * Math.PI * 2 + rand() * 0.9 + tier.yBase;
        ornSlots.push({
          y,
          angle,
          // rest on top of the tuft layer so spheres neither float nor bury
          r: surface + 0.14 + rand() * 0.06,
          scale: 0.07 + rand() * 0.05,
          color: ORNAMENT_COLORS[Math.floor(rand() * ORNAMENT_COLORS.length)]!,
        });
      }
    }
  }
  const ornaments = new THREE.InstancedMesh(ornGeo, ornMat, ornSlots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const col = new THREE.Color();
  ornSlots.forEach((slot, i) => {
    pos.set(Math.cos(slot.angle) * slot.r, slot.y, Math.sin(slot.angle) * slot.r);
    scl.setScalar(slot.scale);
    m.compose(pos, q, scl);
    ornaments.setMatrixAt(i, m);
    col.set(slot.color);
    ornaments.setColorAt(i, col);
  });
  ornaments.instanceMatrix.needsUpdate = true;
  if (ornaments.instanceColor) ornaments.instanceColor.needsUpdate = true;
  group.add(ornaments);

  // small gold hanging caps: baubles read as ornaments, not embedded balls
  const capGeo = new THREE.CylinderGeometry(0.3, 0.34, 0.28, 8);
  capGeo.translate(0, 0.14, 0);
  const caps = new THREE.InstancedMesh(
    capGeo,
    new THREE.MeshStandardMaterial({
      color: 0xd9ad4a,
      roughness: 0.3,
      metalness: 0.8,
    }),
    ornSlots.length,
  );
  ornSlots.forEach((slot, i) => {
    pos.set(
      Math.cos(slot.angle) * slot.r,
      slot.y + slot.scale * 0.88,
      Math.sin(slot.angle) * slot.r,
    );
    m.compose(pos, q, scl.setScalar(slot.scale));
    caps.setMatrixAt(i, m);
  });
  caps.instanceMatrix.needsUpdate = true;
  group.add(caps);

  // ---- garland: golden helix tube wrapping the tree ----
  const helixPoints: THREE.Vector3[] = [];
  const turns = 3.4;
  const garlandBottom = 0.8;
  const garlandTop = tree.topY - 0.9;
  const STEPS = 90;
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    const y = garlandBottom + t * (garlandTop - garlandBottom);
    const a = t * turns * Math.PI * 2 + 0.6;
    // outside the ornament shells so the garland drapes over rather than through
    const r = tree.radiusAt(y) + 0.16;
    helixPoints.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
  }
  const curve = new THREE.CatmullRomCurve3(helixPoints);
  const garland = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 240, 0.028, 6, false),
    new THREE.MeshStandardMaterial({ color: 0xcaa64e, roughness: 0.38, metalness: 0.85 }),
  );
  group.add(garland);

  // beaded pearls threaded along the garland, with the odd cranberry
  const beadCount = 170;
  const beadGeo = new THREE.SphereGeometry(0.036, 8, 6);
  const beadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.28,
    metalness: 0.55,
    emissive: 0xffbf6a,
    emissiveIntensity: 0.16,
  });
  const beads = new THREE.InstancedMesh(beadGeo, beadMat, beadCount);
  const beadGold = new THREE.Color(0xffe7ad);
  const beadDeep = new THREE.Color(0xd9a54a);
  const beadBerry = new THREE.Color(0xb8333a);
  for (let i = 0; i < beadCount; i++) {
    const p = curve.getPoint(i / (beadCount - 1));
    m.compose(p, q, scl.setScalar(1));
    beads.setMatrixAt(i, m);
    col.copy(i % 17 === 0 ? beadBerry : i % 2 === 0 ? beadGold : beadDeep);
    beads.setColorAt(i, col);
  }
  beads.instanceMatrix.needsUpdate = true;
  if (beads.instanceColor) beads.instanceColor.needsUpdate = true;
  group.add(beads);

  // ---- twinkling fairy lights along the garland + scattered on branches ----
  const lightSlots: Array<{ pos: THREE.Vector3; phase: number; speed: number; color: number }> = [];
  for (let i = 0; i < 150; i++) {
    const t = i / 150;
    const p = curve.getPoint(t);
    lightSlots.push({
      pos: p.clone().add(new THREE.Vector3(0, 0.02, 0)),
      phase: rand() * Math.PI * 2,
      speed: 1.6 + rand() * 2.4,
      color: LIGHT_COLORS[Math.floor(rand() * LIGHT_COLORS.length)]!,
    });
  }
  for (let i = 0; i < 150; i++) {
    const y = 0.7 + rand() * (tree.topY - 1.2);
    const a = rand() * Math.PI * 2;
    const r = tree.radiusAt(y) + 0.18;
    lightSlots.push({
      pos: new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r),
      phase: rand() * Math.PI * 2,
      speed: 1.2 + rand() * 2.8,
      color: LIGHT_COLORS[Math.floor(rand() * LIGHT_COLORS.length)]!,
    });
  }
  const lightGeo = new THREE.SphereGeometry(0.04, 8, 6);
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const lights = new THREE.InstancedMesh(lightGeo, lightMat, lightSlots.length);
  lightSlots.forEach((slot, i) => {
    m.compose(slot.pos, q, scl.setScalar(1));
    lights.setMatrixAt(i, m);
    col.set(slot.color);
    lights.setColorAt(i, col);
  });
  lights.instanceMatrix.needsUpdate = true;
  if (lights.instanceColor) lights.instanceColor.needsUpdate = true;
  group.add(lights);

  // ---- glowing star topper ----
  const starGeo = new THREE.ExtrudeGeometry(starShape(0.42, 0.17), {
    depth: 0.1,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  starGeo.center();
  const star = new THREE.Mesh(
    starGeo,
    new THREE.MeshPhysicalMaterial({
      color: 0xffcf4d,
      emissive: 0xffb320,
      emissiveIntensity: 1.0,
      roughness: 0.26,
      metalness: 0.55,
      clearcoat: 1,
      clearcoatRoughness: 0.12,
    }),
  );
  // clear of the top tier tips so the star never sinks into foliage
  star.position.y = tree.topY + 0.45;
  group.add(star);

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture(),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.65,
    }),
  );
  glow.scale.setScalar(1.1);
  glow.position.copy(star.position);
  group.add(glow);

  // anamorphic streak gives the topper a cinematic glint
  const flare = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: flareTexture(),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.4,
    }),
  );
  flare.scale.set(3.6, 0.7, 1);
  flare.position.copy(star.position);
  group.add(flare);

  const starLight = new THREE.PointLight(0xffbf47, 9, 14, 2);
  starLight.position.copy(star.position);
  group.add(starLight);
  // soft warm bounce onto the gifts and lower boughs
  const treeGlow = new THREE.PointLight(0xffc77a, 2.2, 8, 2);
  treeGlow.position.set(0, 2.3, 0);
  group.add(treeGlow);

  // ---- gifts under the tree ----
  const giftPalettes: Array<[number, number]> = [
    [0xc8102e, 0xe6b31e],
    [0x1e3a8a, 0xc9ccd6],
    [0x0f766e, 0xf3ead8],
    [0x7c2d92, 0xe6b31e],
    [0xb45309, 0x14432a],
  ];
  // ---- magical gift open/regen ----
  const randRange = (a: number, b: number): number => a + rand() * (b - a);
  let chimeCtx: AudioContext | null = null;
  const chime = (): void => {
    try {
      chimeCtx ??= new AudioContext();
      if (chimeCtx.state === 'suspended') void chimeCtx.resume();
      const ctx = chimeCtx;
      const notes: Array<[number, number]> = [
        [1567, 0],
        [2093, 0.09],
        [2637, 0.18],
      ];
      for (const [freq, delay] of notes) {
        const t0 = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.08, t0 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.55);
      }
    } catch {
      // audio unavailable — the visuals carry the magic
    }
  };

  interface Burst {
    points: THREE.Points;
    vels: Float32Array;
    light: THREE.PointLight | null; // pooled; null if stolen by a newer burst
    t: number;
  }
  const bursts: Burst[] = [];

  // Fixed pool of burst flash lights. Three.js bakes the active point-light
  // count into every lit material's shader (#define NUM_POINT_LIGHTS); adding
  // or removing PointLights at runtime forces synchronous recompilation of
  // every program variant each time the count changes. The pool keeps the
  // count constant for the app's whole life — idle lights just sit at
  // intensity 0, costing a few uniform slots but zero recompiles.
  const BURST_LIGHT_POOL_SIZE = 8;
  const burstLightPool: THREE.PointLight[] = [];
  for (let i = 0; i < BURST_LIGHT_POOL_SIZE; i++) {
    const pl = new THREE.PointLight(0xffd98a, 0, 4, 2);
    burstLightPool.push(pl);
    group.add(pl);
  }
  const acquireBurstLight = (): THREE.PointLight => {
    const claimed = new Set(bursts.map((b) => b.light));
    for (const pl of burstLightPool) {
      if (pl.intensity <= 0 && !claimed.has(pl)) return pl;
    }
    // All busy: take the light from the oldest burst. Its flash faded out at
    // t=0.8s (particles live to 1.0s), so nothing visible is lost.
    let oldest: Burst | null = null;
    for (const b of bursts) if (!oldest || b.t > oldest.t) oldest = b;
    if (oldest && oldest.light) {
      const stolen = oldest.light;
      oldest.light = null;
      return stolen;
    }
    return burstLightPool[0]!;
  };

  const spawnBurst = (pos: THREE.Vector3): void => {
    const n = 36;
    const positions = new Float32Array(n * 3);
    const vels = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      positions[i * 3] = pos.x;
      positions[i * 3 + 1] = pos.y + 0.2;
      positions[i * 3 + 2] = pos.z;
      const a = randRange(0, Math.PI * 2);
      vels[i * 3] = Math.cos(a) * randRange(0.2, 0.9);
      vels[i * 3 + 1] = randRange(0.6, 1.8);
      vels[i * 3 + 2] = Math.sin(a) * randRange(0.2, 0.9);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xfff0b0,
      size: 0.12,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    const light = acquireBurstLight();
    light.intensity = 6;
    light.position.set(pos.x, pos.y + 0.4, pos.z);
    group.add(points);
    bursts.push({ points, vels, light, t: 0 });
  };

  // ---- doves: released by an opened gift, glide away and fade ----
  interface Dove {
    group: THREE.Group;
    wings: THREE.Mesh[];
    vel: THREE.Vector3;
    t: number;
    life: number;
    mat: THREE.MeshLambertMaterial;
  }
  const doves: Dove[] = [];
  const makeDove = (): void => {
    if (doves.length >= 16) return;
    const mat = new THREE.MeshLambertMaterial({
      color: 0xf6f3ec,
      transparent: true,
    });
    const g = new THREE.Group();
    const body = new THREE.Mesh(DOVE_BODY_GEO, mat);
    body.scale.set(1, 0.85, 1.5);
    g.add(body);
    const head = new THREE.Mesh(DOVE_HEAD_GEO, mat);
    head.position.set(0, 0.035, 0.08);
    g.add(head);
    const wings: THREE.Mesh[] = [];
    for (const [sideIdx, side] of [-1, 1].entries()) {
      const wing = new THREE.Mesh(DOVE_WING_GEOS[sideIdx]!, mat);
      wing.position.set(side * 0.02, 0.02, 0);
      g.add(wing);
      wings.push(wing);
    }
    group.add(g);
    const a = randRange(0, Math.PI * 2);
    doves.push({
      group: g,
      wings,
      vel: new THREE.Vector3(
        Math.cos(a) * randRange(0.5, 1.1),
        randRange(1.2, 1.8),
        Math.sin(a) * randRange(0.5, 1.1),
      ),
      t: 0,
      life: randRange(7, 10),
      mat,
    });
  };
  const spawnDoves = (pos: THREE.Vector3): void => {
    for (let i = 0; i < 2; i++) {
      if (doves.length >= 16) return;
      makeDove();
      const d = doves[doves.length - 1]!;
      d.group.position.set(
        pos.x + (i - 0.5) * 0.24,
        pos.y + 0.25,
        pos.z + (i - 0.5) * 0.24,
      );
    }
  };

  interface GiftAnim {
    group: THREE.Group;
    phase: 'idle' | 'opening' | 'hidden' | 'regen';
    t: number;
    regenAt: number;
    bauble: THREE.Group;
    baubleBaseY: number;
    bounceT: number;
    /** snow-surface height at this gift's spot on the curved planet */
    baseY: number;
  }
  const gifts: GiftAnim[] = [];
  const giftSpots: THREE.Vector3[] = [];

  const giftShadowMat = new THREE.MeshBasicMaterial({
    map: softShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.75,
    toneMapped: false,
  });

  const addGift = (i: number, a: number, dist: number): void => {
    const w = 0.34 + rand() * 0.3;
    const h = 0.26 + rand() * 0.3;
    const d = 0.34 + rand() * 0.3;
    const [body, ribbon] = giftPalettes[i % giftPalettes.length]!;
    const gift = makeGift(rand, w, h, d, body, ribbon);
    gift.position.set(Math.cos(a) * dist, 0, Math.sin(a) * dist);
    gift.position.y = surfaceY(gift.position.x, gift.position.z);
    group.add(gift);
    // conformed contact patch: grounds the box on curved snow
    gift.add(
      conformedShadow(
        w * 0.8,
        d * 0.8,
        gift.position.x,
        gift.position.z,
        gift.position.y,
        gift.rotation.y,
        giftShadowMat,
      ),
    );

    // the bauble an opened gift leaves behind on the snow
    const bauble = new THREE.Group();
    bauble.userData.bauble = true;
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 12, 10),
      new THREE.MeshStandardMaterial({
        color: ORNAMENT_COLORS[(i * 7) % ORNAMENT_COLORS.length]!,
        roughness: 0.15,
        metalness: 0.95,
        envMapIntensity: 1.2,
      }),
    );
    bauble.add(ball);
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.035, 8),
      new THREE.MeshStandardMaterial({
        color: 0xcaa64e,
        roughness: 0.35,
        metalness: 0.85,
      }),
    );
    cap.position.y = 0.105;
    bauble.add(cap);
    bauble.position.copy(gift.position);
    bauble.position.y = gift.position.y + 0.1;
    bauble.visible = false;
    group.add(bauble);

    gifts.push({
      group: gift,
      phase: 'idle',
      t: 0,
      regenAt: 0,
      bauble,
      baubleBaseY: gift.position.y + 0.1,
      bounceT: -1,
      baseY: gift.position.y,
    });
  };

  // 27 gifts (3x) on three rings, spread across the sector that stays clear
  // of the snow-message wedge (1.6 .. 2pi-0.35 rad) and the dog's arc ring
  const WEDGE_START = 1.6;
  const WEDGE_SPAN = Math.PI * 2 - 0.35 - WEDGE_START;
  const GIFT_RINGS = [2.6, 3.1, 3.6];
  for (let i = 0; i < 27; i++) {
    const ring = i % 3;
    const slot = Math.floor(i / 3);
    const a =
      WEDGE_START + WEDGE_SPAN * ((slot + 0.5 + ring * 0.22) / 9) + 0.06;
    addGift(i, a, GIFT_RINGS[ring]! + rand() * 0.18);
  }
  // front layer: gifts nestled between the tree skirt and the snow message,
  // so the foreground reads in layers — message, gifts, tree
  for (let i = 0; i < 6; i++) {
    const a = -0.17 + (1.7 / 5) * i;
    addGift(27 + i, a, 2.6 + rand() * 0.55);
  }
  const baubleToGa = new Map<THREE.Group, GiftAnim>();
  for (const ga of gifts) baubleToGa.set(ga.bauble, ga);
  const syncSpots = (): void => {
    giftSpots.length = 0;
    for (const ga of gifts) {
      if (ga.phase !== 'hidden') giftSpots.push(ga.group.position.clone());
    }
  };
  syncSpots();

  const animOf = (g: THREE.Group): GiftAnim | undefined =>
    gifts.find((ga) => ga.group === g);

  const hitGift = (
    raycaster: THREE.Raycaster,
  ): { group: THREE.Group; dist: number } | null => {
    const targets = gifts.filter((ga) => ga.phase !== 'hidden').map((ga) => ga.group);
    const hits = raycaster.intersectObjects(targets, true);
    if (hits.length === 0) return null;
    let node: THREE.Object3D | null = hits[0]!.object;
    while (node && !gifts.some((ga) => ga.group === node)) node = node.parent;
    return node ? { group: node as THREE.Group, dist: hits[0]!.distance } : null;
  };

  const open = (giftGroup: THREE.Group): void => {
    const ga = animOf(giftGroup);
    if (!ga || ga.phase !== 'idle') return;
    ga.phase = 'opening';
    ga.t = 0;
    spawnBurst(ga.group.position);
    spawnDoves(ga.group.position);
    chime();
    syncSpots();
  };

  const hitBauble = (raycaster: THREE.Raycaster): THREE.Group | null => {
    const hits = raycaster.intersectObjects(
      gifts.filter((ga) => ga.bauble.visible).map((ga) => ga.bauble),
      true,
    );
    if (hits.length === 0) return null;
    let node: THREE.Object3D | null = hits[0]!.object;
    while (node && !node.userData.bauble) node = node.parent;
    return (node as THREE.Group) ?? null;
  };

  const bounceBauble = (baubleGroup: THREE.Group): void => {
    const ga = baubleToGa.get(baubleGroup);
    if (!ga) return;
    ga.bounceT = 0;
    spawnBurst(baubleGroup.position);
  };

  const update = (elapsed: number, dt: number): void => {
    // organic twinkle per bulb
    for (let i = 0; i < lightSlots.length; i++) {
      const slot = lightSlots[i]!;
      const pulse = 0.62 + 0.38 * Math.sin(elapsed * slot.speed + slot.phase);
      col.set(slot.color).multiplyScalar(0.55 + pulse);
      lights.setColorAt(i, col);
    }
    if (lights.instanceColor) lights.instanceColor.needsUpdate = true;
    star.rotation.y = elapsed * 0.35;
    const breathe = 1.1 + Math.sin(elapsed * 1.7) * 0.07;
    glow.scale.setScalar(breathe);
    starLight.intensity = 8 + Math.sin(elapsed * 1.7) * 1.6;
    treeGlow.intensity = 2.1 + Math.sin(elapsed * 1.7) * 0.35;
    (flare.material as THREE.SpriteMaterial).opacity =
      0.34 + 0.1 * Math.sin(elapsed * 1.7 + 0.8);
    flare.scale.set(3.4 + breathe * 0.25, 0.62 + breathe * 0.06, 1);

    // sparkle bursts + flash lights
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i]!;
      b.t += dt;
      const attr = b.points.geometry.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let p = 0; p < arr.length / 3; p++) {
        arr[p * 3]! += b.vels[p * 3]! * dt;
        arr[p * 3 + 1]! += b.vels[p * 3 + 1]! * dt;
        arr[p * 3 + 2]! += b.vels[p * 3 + 2]! * dt;
        b.vels[p * 3 + 1]! -= 1.6 * dt;
      }
      attr.needsUpdate = true;
      (b.points.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - b.t / 1.0);
      if (b.light) b.light.intensity = Math.max(0, 6 * (1 - b.t / 0.8));
      if (b.t > 1.0) {
        group.remove(b.points);
        b.points.geometry.dispose();
        (b.points.material as THREE.PointsMaterial).dispose();
        bursts.splice(i, 1);
      }
    }

    // gift open / hide / regenerate cycles
    const easeOutBack = (x: number): number => {
      const c1 = 1.70158;
      return 1 + (c1 + 1) * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
    };
    for (const ga of gifts) {
      if (ga.phase === 'opening') {
        ga.t += dt;
        const k = Math.min(1, ga.t / 0.9);
        ga.group.rotation.y += 6 * dt;
        ga.group.position.y = ga.baseY + Math.sin(k * Math.PI) * 0.12;
        ga.group.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.15);
        if (ga.t >= 0.9) {
          ga.phase = 'hidden';
          ga.group.visible = false;
          ga.group.scale.setScalar(1);
          ga.group.position.y = ga.baseY;
          // the opened gift leaves its bauble on the snow
          ga.bauble.visible = true;
          ga.regenAt = elapsed + randRange(2.5, 5);
          syncSpots();
        }
      } else if (ga.phase === 'hidden') {
        if (elapsed >= ga.regenAt) {
          ga.phase = 'regen';
          ga.t = 0;
          ga.group.visible = true;
          ga.group.scale.setScalar(0.01);
          ga.bauble.visible = false;
          // silent respawn: the burst is enough, no chime on spontaneous regen
          spawnBurst(ga.group.position);
          syncSpots();
        }
      } else if (ga.phase === 'regen') {
        ga.t += dt;
        const k = Math.min(1, ga.t / 0.7);
        ga.group.scale.setScalar(Math.max(0.01, easeOutBack(k)));
        if (ga.t >= 0.7) {
          ga.phase = 'idle';
          ga.group.scale.setScalar(1);
          ga.group.rotation.y = 0;
        }
      }
      // tapped bauble: hop, spin, sparkle
      if (ga.bounceT >= 0) {
        ga.bounceT += dt;
        const bk = ga.bounceT / 0.6;
        if (bk >= 1) {
          ga.bounceT = -1;
          ga.bauble.position.y = ga.baubleBaseY;
          ga.bauble.rotation.y = 0;
        } else {
          ga.bauble.position.y =
            ga.baubleBaseY + Math.sin(bk * Math.PI) * 0.22;
          ga.bauble.rotation.y += 6 * dt;
        }
      }
    }

    // doves: flap out of the opened gift, settle to a glide, fade away
    for (let i = doves.length - 1; i >= 0; i--) {
      const dv = doves[i]!;
      dv.t += dt;
      dv.group.position.addScaledVector(dv.vel, dt);
      dv.vel.y += (0.4 - dv.vel.y) * Math.min(1, dt * 1.5);
      const flap = Math.sin(dv.t * 16) * 0.7;
      dv.wings[0]!.rotation.z = 0.25 + flap;
      dv.wings[1]!.rotation.z = -(0.25 + flap);
      dv.group.rotation.y = Math.atan2(dv.vel.x, dv.vel.z);
      if (dv.t > dv.life - 1) dv.mat.opacity = Math.max(0, dv.life - dv.t);
      if (dv.t >= dv.life) {
        group.remove(dv.group);
        dv.mat.dispose();
        doves.splice(i, 1);
      }
    }
  };

  return { group, giftSpots, update, open, hitGift, hitBauble, bounceBauble };
}