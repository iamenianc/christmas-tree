import * as THREE from 'three';
import { surfaceY } from './planet';

/**
 * A soft shadow patch that follows the curved snow instead of hovering over
 * it. `halfX/halfZ` are local half-extents; the mesh is built in the local
 * space of an object anchored at (x, z) with the given yaw.
 */
export function conformedShadow(
  halfX: number,
  halfZ: number,
  x: number,
  z: number,
  baseY: number,
  yaw: number,
  material: THREE.Material,
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(halfX * 2, halfZ * 2, 6, 6);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const lz = pos.getZ(i);
    const wx = x + lx * cos + lz * sin;
    const wz = z - lx * sin + lz * cos;
    pos.setY(i, surfaceY(wx, wz) - baseY);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = 0.012;
  mesh.renderOrder = 1;
  return mesh;
}