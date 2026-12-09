import * as THREE from 'three';
import { DOME_R, SEAM_Y, surfaceY } from './planet';

export interface Snowfall {
  points: THREE.Points;
  update(dt: number, elapsed: number): void;
  setEnabled(enabled: boolean): void;
  /** 0 = compact cloud around the tree, 1 = fills the whole glass dome. */
  setSpread(t: number): void;
}

function flakeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.65)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// near view: a compact cloud; full spread: fills the dome (flake count and
// size grow with it so coverage stays visible from far away)
const COUNT = 9000;
const COUNT_NEAR = 1400;
const HEIGHT = 16;
const RADIUS = 14;
const HEIGHT_FAR = 30;
const RADIUS_FAR = 36;
const SIZE_NEAR = 0.085;
const SIZE_FAR = 0.26;

export function createSnow(radiusAt?: (y: number) => number): Snowfall {
  const positions = new Float32Array(COUNT * 3);
  const colors = new Float32Array(COUNT * 3);
  const speeds = new Float32Array(COUNT);
  const phases = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * RADIUS;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = Math.random() * HEIGHT;
    positions[i * 3 + 2] = Math.sin(a) * r;
    // fade flakes out toward the volume rim so the fall has no hard edge
    const t = Math.min(1, Math.max(0, (r - 9) / (RADIUS - 9)));
    const shade = 1 - t * t;
    colors[i * 3] = shade;
    colors[i * 3 + 1] = shade;
    colors[i * 3 + 2] = shade;
    speeds[i] = 0.55 + Math.random() * 0.85;
    phases[i] = Math.random() * Math.PI * 2;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 0.085,
    map: flakeTexture(),
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    sizeAttenuation: true,
    vertexColors: true,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  geometry.setDrawRange(0, COUNT_NEAR);

  let spread = 0;
  let curR = RADIUS;
  let curH = HEIGHT;
  const setSpread = (t: number): void => {
    const next = Math.max(0, Math.min(1, t));
    if (Math.abs(next - spread) < 1e-4) return;
    spread = next;
    const newR = RADIUS + (RADIUS_FAR - RADIUS) * next;
    const newH = HEIGHT + (HEIGHT_FAR - HEIGHT) * next;
    const kr = newR / curR;
    const kh = newH / curH;
    const arr = (geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
    // stretch the whole field so the volume grows smoothly (no popping)
    for (let i = 0; i < COUNT; i++) {
      arr[i * 3]! *= kr;
      arr[i * 3 + 1]! *= kh;
      arr[i * 3 + 2]! *= kr;
    }
    curR = newR;
    curH = newH;
    geometry.setDrawRange(0, Math.round(COUNT_NEAR + (COUNT - COUNT_NEAR) * next));
    material.size = SIZE_NEAR + (SIZE_FAR - SIZE_NEAR) * next;
  };

  const update = (dt: number, elapsed: number): void => {
    const attr = geometry.attributes.position as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const colAttr = geometry.attributes.color as THREE.BufferAttribute;
    const carr = colAttr.array as Float32Array;
    for (let i = 0; i < COUNT; i++) {
      const x = arr[i * 3] ?? 0;
      const z = arr[i * 3 + 2] ?? 0;
      let y = (arr[i * 3 + 1] ?? 0) - speeds[i]! * dt;
      // land on the curved snow surface, not an imaginary flat plane
      const ground = surfaceY(x, z);
      if (y < ground) y += curH;
      let nx = x + Math.sin(elapsed * 0.7 + phases[i]!) * 0.12 * dt;
      let nz = z + Math.cos(elapsed * 0.6 + phases[i]!) * 0.12 * dt;
      // slide flakes out of the foliage volume instead of falling through it
      if (radiusAt && y < 7) {
        const hr = Math.hypot(nx, nz);
        const need = radiusAt(y) + 0.12;
        if (hr < need) {
          const s = need / Math.max(hr, 0.001);
          nx *= s;
          nz *= s;
        }
      }
      arr[i * 3 + 1] = y;
      arr[i * 3] = nx;
      arr[i * 3 + 2] = nz;
      // soft cloud edges: fade radially toward the rim and at top/bottom
      const hr = Math.hypot(nx, nz);
      let rt = (hr - curR * 0.5) / (curR * 0.5);
      rt = rt < 0 ? 0 : rt > 1 ? 1 : rt;
      let vt = (y - curH * 0.78) / (curH * 0.22);
      vt = vt < 0 ? 0 : vt > 1 ? 1 : vt;
      // stay inside the glass: fade out approaching the dome wall
      let dt2 = (Math.hypot(hr, y - SEAM_Y) / (DOME_R - 1.5) - 0.8) / 0.2;
      dt2 = dt2 < 0 ? 0 : dt2 > 1 ? 1 : dt2;
      const shade =
        (1 - rt) * (1 - rt) * (1 - vt) * (1 - dt2) * Math.min(1, Math.max(0, y - ground) / 2);
      carr[i * 3] = shade;
      carr[i * 3 + 1] = shade;
      carr[i * 3 + 2] = shade;
    }
    attr.needsUpdate = true;
    colAttr.needsUpdate = true;
  };

  const setEnabled = (enabled: boolean): void => {
    points.visible = enabled;
  };

  return { points, update, setEnabled, setSpread };
}