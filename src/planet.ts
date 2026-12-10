import * as THREE from 'three';

/** The scene sits on a small snow planet so pulling far out shows real curvature. */
export const PLANET_R = 120;
/** Rendered snow-cap extent (objects never live past ~18 m). */
const CAP_RADIUS = 40;
/** Height of the snow rim where the glass dome meets the base. */
export const SEAM_Y = Math.sqrt(PLANET_R * PLANET_R - CAP_RADIUS * CAP_RADIUS) - PLANET_R;
/** Glass dome: a hemisphere whose base circle is exactly the snow rim. */
export const DOME_R = CAP_RADIUS;
/** Outer radius of the flat solid base the dome sits on — just proud of the
 *  glass rim (DOME_R); anything wider reads as a UFO saucer. */
export const BASE_R = 42.5;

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
  // fade to flat at the rim so the snow meets the glass seam exactly
  const edge = Math.min(1, Math.max(0, (r - 31) / 9));
  const rim = 1 - edge * edge * (3 - 2 * edge);
  const n =
    0.16 * Math.sin(x * 0.55 + 1.7) * Math.cos(z * 0.48 - 0.6) +
    0.09 * Math.sin((x + z) * 0.33 + 0.9) +
    0.05 * Math.cos((x - z) * 0.61 + 2.2);
  // the cottage pad is levelled so its foundation never bridges a drift
  const dh = Math.hypot(x - 2.5, z + 14.3);
  const houseFlat = THREE.MathUtils.smoothstep(dh, 2.1, 4.2);
  return n * mask * rim * houseFlat;
}

/** Upward-facing spherical cap centred on the trunk; reuse the snow material. */
export function makePlanetMesh(material: THREE.Material): THREE.Mesh {
  const geo = new THREE.SphereGeometry(
    PLANET_R,
    128,
    32,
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

/** Wide flat base the dome sits on: top face level with the snow rim, flat
 *  underside, small bevels top and bottom. */
export function makeBase(material: THREE.Material): THREE.Mesh {
  const top = SEAM_Y - 0.02;
  const bottom = SEAM_Y - 7;
  const pts = [
    new THREE.Vector2(0.001, bottom),
    new THREE.Vector2(BASE_R - 2, bottom),
    new THREE.Vector2(BASE_R, bottom + 2),
    new THREE.Vector2(BASE_R, top - 1.5),
    new THREE.Vector2(BASE_R - 1.5, top),
    new THREE.Vector2(0.001, top),
  ];
  const geo = new THREE.LatheGeometry(pts, 96);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, material);
}
