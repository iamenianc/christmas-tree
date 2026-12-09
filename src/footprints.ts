import * as THREE from 'three';
import { surfaceY } from './planet';

/**
 * Footprints pressed into the snow by the dog and the flock. A ring-buffered
 * InstancedMesh: each stamp fades from imprint-shadow to snow colour over its
 * life, so old prints melt away without per-instance alpha sorting.
 */

const MAX = 480;
const LIFE_SECONDS = 30;
const IMPRINT = new THREE.Color(0x9fb4d4);
const SNOW = new THREE.Color(0xdfe9f6);

export interface Footprints {
  group: THREE.Group;
  /** Press one print at a horizontal position, facing `yaw`. */
  stamp(x: number, z: number, yaw: number, scale: number): void;
  update(dt: number): void;
}

export function createFootprints(): Footprints {
  const geo = new THREE.PlaneGeometry(0.15, 0.24);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;

  const ages = new Float32Array(MAX).fill(LIFE_SECONDS + 1);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const col = new THREE.Color();
  let cursor = 0;

  // seed every slot as a hidden zero-scale instance with an initialised colour buffer
  for (let i = 0; i < MAX; i++) {
    m.compose(pos.set(0, -10, 0), q.identity(), scl.setScalar(0));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, col.copy(IMPRINT));
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  const group = new THREE.Group();
  group.add(mesh);

  const stamp = (x: number, z: number, yaw: number, scale: number): void => {
    const i = cursor;
    cursor = (cursor + 1) % MAX;
    ages[i] = 0;
    pos.set(x, surfaceY(x, z) + 0.015, z);
    q.setFromAxisAngle(up, yaw);
    m.compose(pos, q, scl.setScalar(scale));
    mesh.setMatrixAt(i, m);
  };

  const update = (dt: number): void => {
    let touched = false;
    for (let i = 0; i < MAX; i++) {
      if (ages[i]! > LIFE_SECONDS) continue;
      ages[i] = ages[i]! + dt;
      const t = Math.min(1, ages[i]! / LIFE_SECONDS);
      if (t >= 1) {
        m.compose(pos.set(0, -10, 0), q.identity(), scl.setScalar(0));
        mesh.setMatrixAt(i, m);
      } else {
        col.lerpColors(IMPRINT, SNOW, t);
        mesh.setColorAt(i, col);
      }
      touched = true;
    }
    if (touched) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  };

  return { group, stamp, update };
}