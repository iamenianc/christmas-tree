import * as THREE from 'three';
import { mulberry32, type TreeBuild } from './tree';

export interface DecorBuild {
  group: THREE.Group;
  giftSpots: THREE.Vector3[];
  update(elapsed: number): void;
}

const ORNAMENT_COLORS = [0xc8102e, 0xe6b31e, 0xc9ccd6, 0x1e3a8a, 0xf3ead8, 0x8a1f3d];
const LIGHT_COLORS = [0xffdf9e, 0xffc466, 0xff9d5c, 0xfff3c4, 0xffe9b0];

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
  const bodyMat = new THREE.MeshStandardMaterial({ color: body, roughness: 0.42, metalness: 0.08 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat);
  box.position.y = h / 2;
  g.add(box);

  const ribbonMat = new THREE.MeshStandardMaterial({
    color: ribbon,
    roughness: 0.3,
    metalness: 0.35,
  });
  const stripA = new THREE.Mesh(new THREE.BoxGeometry(w * 0.16, h + 0.02, d + 0.02), ribbonMat);
  stripA.position.y = h / 2;
  g.add(stripA);
  const stripB = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, h + 0.02, d * 0.16), ribbonMat);
  stripB.position.y = h / 2;
  g.add(stripB);

  const bowMat = ribbonMat;
  const loopGeo = new THREE.TorusGeometry(Math.min(w, d) * 0.16, Math.min(w, d) * 0.05, 8, 16);
  const loopA = new THREE.Mesh(loopGeo, bowMat);
  loopA.position.set(-Math.min(w, d) * 0.14, h + 0.02, 0);
  loopA.rotation.set(Math.PI / 2.4, 0.4, 0);
  g.add(loopA);
  const loopB = new THREE.Mesh(loopGeo, bowMat);
  loopB.position.set(Math.min(w, d) * 0.14, h + 0.02, 0);
  loopB.rotation.set(Math.PI / 2.4, -0.4, 0);
  g.add(loopB);
  const knot = new THREE.Mesh(
    new THREE.SphereGeometry(Math.min(w, d) * 0.07, 10, 8),
    bowMat,
  );
  knot.position.y = h + 0.02;
  g.add(knot);

  g.rotation.y = rand() * Math.PI * 2;
  return g;
}

export function buildDecorations(tree: TreeBuild): DecorBuild {
  const rand = mulberry32(1225);
  const group = new THREE.Group();

  // ---- reflective ornaments on the outer branch surface ----
  const ornGeo = new THREE.SphereGeometry(1, 14, 12);
  const ornMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.16,
    metalness: 0.95,
    envMapIntensity: 1.4,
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
    new THREE.MeshStandardMaterial({
      color: 0xffcf4d,
      emissive: 0xffb320,
      emissiveIntensity: 2.2,
      roughness: 0.3,
      metalness: 0.5,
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
    }),
  );
  glow.scale.setScalar(1.25);
  glow.position.copy(star.position);
  group.add(glow);

  const starLight = new THREE.PointLight(0xffbf47, 9, 14, 2);
  starLight.position.copy(star.position);
  group.add(starLight);

  // ---- gifts under the tree ----
  const giftPalettes: Array<[number, number]> = [
    [0xc8102e, 0xe6b31e],
    [0x1e3a8a, 0xc9ccd6],
    [0x0f766e, 0xf3ead8],
    [0x7c2d92, 0xe6b31e],
    [0xb45309, 0x14432a],
  ];
  const giftSpots: THREE.Vector3[] = [];
  for (let i = 0; i < 9; i++) {
    // alternating rings + tight jitter so neighbour gifts never intersect
    const a = (i / 9) * Math.PI * 2 + (i % 2) * 0.22 + 0.11;
    const dist = i % 2 === 0 ? 1.9 + rand() * 0.3 : 2.6 + rand() * 0.3;
    const w = 0.42 + rand() * 0.38;
    const h = 0.3 + rand() * 0.36;
    const d = 0.42 + rand() * 0.38;
    const [body, ribbon] = giftPalettes[i % giftPalettes.length]!;
    const gift = makeGift(rand, w, h, d, body, ribbon);
    gift.position.set(Math.cos(a) * dist, 0, Math.sin(a) * dist);
    group.add(gift);
    giftSpots.push(gift.position.clone());
  }

  const update = (elapsed: number): void => {
    // organic twinkle per bulb
    for (let i = 0; i < lightSlots.length; i++) {
      const slot = lightSlots[i]!;
      const pulse = 0.62 + 0.38 * Math.sin(elapsed * slot.speed + slot.phase);
      col.set(slot.color).multiplyScalar(0.55 + pulse);
      lights.setColorAt(i, col);
    }
    if (lights.instanceColor) lights.instanceColor.needsUpdate = true;
    star.rotation.y = elapsed * 0.35;
    const breathe = 1.25 + Math.sin(elapsed * 1.7) * 0.08;
    glow.scale.setScalar(breathe);
    starLight.intensity = 8 + Math.sin(elapsed * 1.7) * 1.6;
  };

  return { group, giftSpots, update };
}