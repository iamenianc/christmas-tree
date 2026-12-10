import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceY } from './planet';
import { mulberry32 } from './tree';
import { barkTexture } from './textures';

/**
 * Background dressing for the snowfield: a sparse ring of frosted pines and
 * half-buried rocks. Everything is merged into two draw calls; placement is
 * seeded so the horizon is stable across loads. The centre, the cottage and
 * the reindeer's prance ring stay clear.
 */
export function createLandscape(): THREE.Group {
  const group = new THREE.Group();
  const rand = mulberry32(20261210);

  const trunkGeos: THREE.BufferGeometry[] = [];
  const foliageGeos: THREE.BufferGeometry[] = [];
  const rockGeos: THREE.BufferGeometry[] = [];

  const green = new THREE.Color(0x174233);
  const greenDeep = new THREE.Color(0x0d2c23);
  const snow = new THREE.Color(0xdce9f2);
  const rockBase = new THREE.Color(0x6f7480);

  const addPine = (x: number, z: number, scale: number): void => {
    const ground = surfaceY(x, z);
    const tiers = 3 + Math.floor(rand() * 3);
    const baseR = (0.75 + rand() * 0.5) * scale;
    const tierH = (0.85 + rand() * 0.35) * scale;
    const trunkH = 0.5 * scale;
    const trunk = new THREE.CylinderGeometry(
      0.06 * scale,
      0.12 * scale,
      trunkH,
      7,
    );
    trunk.translate(x, ground + trunkH / 2 - 0.08, z);
    trunkGeos.push(trunk);

    const tone = green.clone().lerp(greenDeep, rand() * 0.7);
    for (let t = 0; t < tiers; t++) {
      const f = t / tiers;
      const r = baseR * (1 - f * 0.72);
      const h = tierH * (1 - f * 0.18);
      const y = ground + trunkH * 0.6 + t * tierH * 0.62;
      const geo = new THREE.ConeGeometry(r, h, 9, 3);
      geo.translate(0, h / 2, 0);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const norm = geo.attributes.normal as THREE.BufferAttribute;
      const colors = new Float32Array(pos.count * 3);
      const c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const ny = norm.getY(i);
        const local = Math.max(0, Math.min(1, pos.getY(i) / h));
        const patch = 0.5 + 0.5 * Math.sin(i * 12.9898 + t * 4.1);
        const snowAmt =
          THREE.MathUtils.smoothstep(ny, 0.3, 0.85) * (0.3 + local * 0.55) * patch;
        c.copy(tone).lerp(snow, Math.min(0.82, snowAmt));
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.translate(x, y, z);
      foliageGeos.push(geo);
    }
  };

  const house = new THREE.Vector2(2.5, -14.3);
  let placed = 0;
  let guard = 0;
  while (placed < 17 && guard++ < 400) {
    const a = rand() * Math.PI * 2;
    const r = 22 + rand() * 11;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (Math.hypot(x - house.x, z - house.y) < 6) continue;
    addPine(x, z, 0.75 + rand() * 0.75);
    placed++;
  }

  const addRock = (x: number, z: number, s: number): void => {
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const norm = geo.attributes.normal as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const snowAmt = THREE.MathUtils.smoothstep(norm.getY(i), 0.25, 0.8);
      c.copy(rockBase).lerp(snow, snowAmt * 0.85);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, surfaceY(x, z) + s * 0.12, z),
      new THREE.Quaternion().setFromEuler(
        new THREE.Euler(rand() * 0.5, rand() * Math.PI, rand() * 0.4),
      ),
      new THREE.Vector3(s * 1.25, s * 0.72, s),
    );
    geo.applyMatrix4(m);
    rockGeos.push(geo);
  };
  for (let i = 0; i < 11; i++) {
    const a = rand() * Math.PI * 2;
    const r = 16 + rand() * 16;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (Math.hypot(x - house.x, z - house.y) < 4.5) continue;
    addRock(x, z, 0.25 + rand() * 0.5);
  }

  const bark = barkTexture();
  bark.repeat.set(1, 2);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x8a735c, map: bark });
  const trunks = new THREE.Mesh(mergeGeometries(trunkGeos, false)!, trunkMat);
  group.add(trunks);

  const foliageMat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
  });
  const foliage = new THREE.Mesh(mergeGeometries(foliageGeos, false)!, foliageMat);
  group.add(foliage);

  const rockMat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
  });
  const rocks = new THREE.Mesh(mergeGeometries(rockGeos, false)!, rockMat);
  group.add(rocks);

  return group;
}