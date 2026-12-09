import * as THREE from 'three';

/** The scene sits on a small snow planet so pulling far out shows real curvature. */
export const PLANET_R = 120;
/** Rendered snow-cap extent (objects never live past ~18 m). */
const CAP_RADIUS = 40;

/** Snow-surface height at a horizontal offset from the tree trunk. */
export function surfaceY(x: number, z: number): number {
  const v = PLANET_R * PLANET_R - x * x - z * z;
  return Math.sqrt(Math.max(0, v)) - PLANET_R;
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
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = -PLANET_R;
  return mesh;
}