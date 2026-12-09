import * as THREE from 'three';

export interface Snowfall {
  points: THREE.Points;
  update(dt: number, elapsed: number): void;
  setEnabled(enabled: boolean): void;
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

const COUNT = 1400;
const HEIGHT = 16;
const RADIUS = 14;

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

  const update = (dt: number, elapsed: number): void => {
    const attr = geometry.attributes.position as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const colAttr = geometry.attributes.color as THREE.BufferAttribute;
    const carr = colAttr.array as Float32Array;
    for (let i = 0; i < COUNT; i++) {
      const x = arr[i * 3] ?? 0;
      const z = arr[i * 3 + 2] ?? 0;
      let y = (arr[i * 3 + 1] ?? 0) - speeds[i]! * dt;
      if (y < 0) y += HEIGHT;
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
      let rt = (Math.hypot(nx, nz) - 7) / 7;
      rt = rt < 0 ? 0 : rt > 1 ? 1 : rt;
      let vt = (y - 12.5) / 3.5;
      vt = vt < 0 ? 0 : vt > 1 ? 1 : vt;
      const shade = (1 - rt) * (1 - rt) * (1 - vt) * Math.min(1, y / 2);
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

  return { points, update, setEnabled };
}