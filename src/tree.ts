import * as THREE from 'three';

/** Deterministic PRNG so the tree silhouette is stable between loads. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Tier {
  yBase: number;
  height: number;
  radius: number;
}

export interface TreeBuild {
  group: THREE.Group;
  tiers: Tier[];
  topY: number;
  /** Foliage silhouette radius at a world height. */
  radiusAt(y: number): number;
}

const TIER_COUNT = 6;

export function buildTree(): TreeBuild {
  const rand = mulberry32(20261225);
  const group = new THREE.Group();

  const tiers: Tier[] = [];
  for (let i = 0; i < TIER_COUNT; i++) {
    const t = i / (TIER_COUNT - 1);
    const radius = 2.1 * (1 - t * 0.8) + 0.3;
    const yBase = 0.42 + i * 0.74;
    const height = 1.22 - t * 0.28;
    tiers.push({ yBase, height, radius });
  }
  const topTier = tiers[TIER_COUNT - 1]!;
  const topY = topTier.yBase + topTier.height;

  const radiusAt = (y: number): number => {
    for (let i = tiers.length - 1; i >= 0; i--) {
      const tier = tiers[i]!;
      if (y >= tier.yBase) {
        const local = (y - tier.yBase) / tier.height;
        return Math.max(0.1, tier.radius * (1 - Math.min(1, Math.max(0, local))));
      }
    }
    return 0.1;
  };

  // foliage tiers: displaced cones with ragged branch tips
  // Lambert, not Standard: foliage covers most of the screen and the cheap
  // shader keeps low-end/software GPUs smooth with no visible difference here.
  const foliageMat = new THREE.MeshLambertMaterial({
    color: 0x0d3320,
    flatShading: true,
  });
  for (const tier of tiers) {
    const geo = new THREE.ConeGeometry(tier.radius, tier.height, 18, 7);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const angle = Math.atan2(v.z, v.x);
      const r = Math.hypot(v.x, v.z);
      if (r > 0.001) {
        // organic radial waviness
        const wobble =
          1 +
          0.055 * Math.sin(angle * 5 + tier.yBase * 3) +
          0.035 * Math.sin(angle * 11 - tier.yBase);
        let scale = wobble;
        // ragged, drooping branch tips at the tier skirt
        const localY = v.y + tier.height / 2;
        if (localY < 0.22) {
          scale *= 1 + rand() * 0.16;
          v.y -= rand() * 0.1;
        }
        v.x *= scale;
        v.z *= scale;
      }
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, foliageMat);
    mesh.position.y = tier.yBase + tier.height / 2;
    group.add(mesh);
  }

  // branch tufts: instanced cones hugging each tier surface, tips outward-down
  // short, wide needle clumps hugging the tier, not long dangling spikes
  const tuftGeo = new THREE.ConeGeometry(0.19, 0.42, 5);
  tuftGeo.translate(0, 0.21, 0);
  tuftGeo.scale(0.55, 1, 1);
  const tuftMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    flatShading: true,
  });
  const tuftSlots: Array<{ y: number; angle: number; ringR: number; scale: number; shade: number }> = [];
  for (let ti = 0; ti < tiers.length; ti++) {
    const tier = tiers[ti]!;
    const rings = 7;
    for (let r = 0; r < rings; r++) {
      const y = tier.yBase + 0.08 + (r / (rings - 1)) * (tier.height * 0.76);
      const ringR = radiusAt(y);
      const count = Math.max(10, Math.round(ringR * 12));
      for (let c = 0; c < count; c++) {
        const angle = (c / count) * Math.PI * 2 + rand() * 0.5 + ti * 0.7;
        tuftSlots.push({
          y,
          angle,
          ringR: ringR - 0.02,
          scale: 0.7 + rand() * 0.6,
          shade: 0.75 + rand() * 0.45,
        });
      }
    }
  }
  const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftSlots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const posV = new THREE.Vector3();
  const color = new THREE.Color();
  tuftSlots.forEach((slot, i) => {
    posV.set(Math.cos(slot.angle) * slot.ringR, slot.y, Math.sin(slot.angle) * slot.ringR);
    dir.set(Math.cos(slot.angle) * 0.75, -0.62, Math.sin(slot.angle) * 0.75).normalize();
    q.setFromUnitVectors(up, dir);
    scl.setScalar(slot.scale);
    m.compose(posV, q, scl);
    tufts.setMatrixAt(i, m);
    color.setHSL(0.37, 0.5, 0.09 + slot.shade * 0.075);
    tufts.setColorAt(i, color);
  });
  tufts.instanceMatrix.needsUpdate = true;
  if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
  group.add(tufts);

  // trunk + base plinth
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.24, 1.0, 10),
    new THREE.MeshLambertMaterial({ color: 0x5b4330 }),
  );
  trunk.position.y = 0.5;
  group.add(trunk);

  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(1.05, 1.25, 0.16, 24),
    new THREE.MeshLambertMaterial({ color: 0x4a3527 }),
  );
  plinth.position.y = 0.08;
  group.add(plinth);

  return { group, tiers, topY, radiusAt };
}