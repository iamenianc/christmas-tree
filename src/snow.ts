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
  const speeds = new Float32Array(COUNT);
  const phases = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * RADIUS;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = Math.random() * HEIGHT;
    positions[i * 3 + 2] = Math.sin(a) * r;
    speeds[i] = 0.55 + Math.random() * 0.85;
    phases[i] = Math.random() * Math.PI * 2;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 0.085,
    map: flakeTexture(),
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;

  const update = (dt: number, elapsed: number): void => {
    const attr = geometry.attributes.position as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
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
    }
    attr.needsUpdate = true;
  };

  const setEnabled = (enabled: boolean): void => {
    points.visible = enabled;
  };

  return { points, update, setEnabled };
}