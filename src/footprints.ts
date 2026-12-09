import * as THREE from 'three';
import { surfaceY } from './planet';

/**
 * Footprints pressed into the snow by the dog and the flock. Each print is a
 * small lathe-built dimple — sunken centre, raised snow rim — lit by the
 * scene lights so it reads as a real depression, not a flat decal. A ring
 * buffer fades each print's tint back to snow colour over its life.
 */

const MAX = 480;
const LIFE_SECONDS = 30;
const IMPRINT = new THREE.Color(0x7d95bd);
const SNOW = new THREE.Color(0xdfe9f6);

export interface Footprints {
  group: THREE.Group;
  /** Press one print at a horizontal position, facing `yaw`. */
  stamp(x: number, z: number, yaw: number, scale: number): void;
  update(dt: number): void;
}

function dimpleGeometry(): THREE.BufferGeometry {
  // profile from the sunken centre out to the pushed-up snow rim
  const pts = [
    new THREE.Vector2(0.001, -0.028),
    new THREE.Vector2(0.045, -0.023),
    new THREE.Vector2(0.075, -0.008),
    new THREE.Vector2(0.09, 0.008),
    new THREE.Vector2(0.105, 0.0),
    new THREE.Vector2(0.12, -0.001),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.computeVertexNormals();
  return geo;
}

export function createFootprints(): Footprints {
  const mesh = new THREE.InstancedMesh(dimpleGeometry(), dimpleMaterial(), MAX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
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
    // sink the dimple so its rim crest sits just proud of the surface
    pos.set(x, surfaceY(x, z) + 0.004, z);
    q.setFromAxisAngle(up, yaw);
    m.compose(pos, q, scl.set(scale, scale * 0.8, scale));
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

// lit white diffuse so instanceColor tints exactly and the scene lights
// shade the dent like real pressed snow
function dimpleMaterial(): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color: 0xffffff });
}