import * as THREE from 'three';

/** The scene sits on a small snow planet so pulling far out shows real curvature. */
export const PLANET_R = 120;
/** Rendered snow-cap extent (objects never live past ~18 m). */
const CAP_RADIUS = 40;

/** Snow-surface height at a horizontal offset from the tree trunk. */
export function surfaceY(x: number, z: number): number {
  const v = PLANET_R * PLANET_R - x * x - z * z;
  return Math.sqrt(Math.max(0, v)) - PLANET_R + terrainBump(x, z);
}

/** Gentle seamless undulation so the field never reads as a flat disc with
 *  props on it; flattened near the trunk where gifts and the tree sit. */
export function terrainBump(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const mask = Math.min(1, Math.max(0, (r - 3.5) / 3));
  const n =
    0.1 * Math.sin(x * 0.55 + 1.7) * Math.cos(z * 0.48 - 0.6) +
    0.06 * Math.sin((x + z) * 0.33 + 0.9) +
    0.04 * Math.cos((x - z) * 0.61 + 2.2);
  return n * mask;
}

/** Upward-facing spherical cap centred on the trunk; reuse the snow material. */
export function makePlanetMesh(material: THREE.Material): THREE.Mesh {
  const geo = new THREE.SphereGeometry(
    PLANET_R,
    96,
    24,
    0,
    Math.PI * 2,
    0,
    Math.asin(CAP_RADIUS / PLANET_R),
  );
  // push the cap verts along the terrain bump so mesh and surfaceY agree
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const len = Math.hypot(v.x, v.y, v.z);
    const ux = v.x / len;
    const uy = v.y / len;
    const uz = v.z / len;
    const d = terrainBump(v.x, v.z);
    pos.setXYZ(i, v.x + ux * d, v.y + uy * d, v.z + uz * d);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = -PLANET_R;
  return mesh;
}