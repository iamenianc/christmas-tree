import * as THREE from 'three';
import { DOME_R, SEAM_Y, surfaceY } from './planet';
import { snowflakeTexture } from './textures';

export type SnowDensity = 'off' | 'light' | 'medium' | 'heavy';

/** Default flake density; medium is a denser fall than the old near cloud. */
export const DEFAULT_SNOW_DENSITY: SnowDensity = 'medium';

export interface Snowfall {
  points: THREE.Points;
  glints: THREE.Points;
  update(dt: number, elapsed: number): void;
  /** Flake density preset; off hides the whole snow system. */
  setDensity(level: SnowDensity): void;
  /** 0 = compact cloud around the tree, 1 = fills the whole glass dome. */
  setSpread(t: number): void;
}

// near view: a compact cloud; full spread: fills the dome (flake count and
// size grow with it so coverage stays visible from far away)
const COUNT = 9000;
/** Fraction of the full flake pool drawn at the near view, per preset. */
const DENSITY_NEAR_FRAC: Record<SnowDensity, number> = {
  off: 0,
  light: 0.2,
  medium: 0.47,
  heavy: 0.87,
};
const HEIGHT = 20;
const RADIUS = 22;
const HEIGHT_FAR = 30;
const RADIUS_FAR = 36;
const SIZE_NEAR = 0.1;
const SIZE_FAR = 0.28;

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
    size: 0.1,
    map: snowflakeTexture(),
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    sizeAttenuation: true,
    vertexColors: true,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;

  let spread = 0;
  let density: SnowDensity = DEFAULT_SNOW_DENSITY;
  let curR = RADIUS;
  let curH = HEIGHT;

  // draw range follows both the zoom spread and the chosen density preset
  const applyDensity = (): void => {
    const nearFrac = DENSITY_NEAR_FRAC[density];
    geometry.setDrawRange(0, Math.round(COUNT * (nearFrac + (1 - nearFrac) * spread)));
    const on = density !== 'off';
    points.visible = on;
    glints.visible = on;
  };

  const setDensity = (level: SnowDensity): void => {
    density = level;
    applyDensity();
  };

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
    material.size = SIZE_NEAR + (SIZE_FAR - SIZE_NEAR) * next;
    applyDensity();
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
    glintUniforms.uTime.value = elapsed;
  };

  // sparse sparkle where moonlight catches the snow crust
  const glintUniforms = { uTime: { value: 0 } };
  const glintCount = 220;
  const gPos = new Float32Array(glintCount * 3);
  const gPhase = new Float32Array(glintCount);
  const gSize = new Float32Array(glintCount);
  for (let i = 0; i < glintCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 2.5 + Math.sqrt(Math.random()) * 19;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    gPos[i * 3] = x;
    gPos[i * 3 + 1] = surfaceY(x, z) + 0.025;
    gPos[i * 3 + 2] = z;
    gPhase[i] = Math.random();
    gSize[i] = 0.6 + Math.random() * 0.9;
  }
  const glintGeo = new THREE.BufferGeometry();
  glintGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
  glintGeo.setAttribute('aPhase', new THREE.BufferAttribute(gPhase, 1));
  glintGeo.setAttribute('aSize', new THREE.BufferAttribute(gSize, 1));
  const glintMat = new THREE.ShaderMaterial({
    uniforms: glintUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute float aSize;
      uniform float uTime;
      varying float vAlpha;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = min(26.0, aSize * (55.0 / max(0.1, -mv.z)));
        float s = sin(uTime * (0.8 + fract(aPhase) * 0.7) + aPhase * 6.2831);
        vAlpha = pow(max(0.0, s), 10.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = 1.0 - smoothstep(0.0, 0.5, d);
        a *= a * vAlpha;
        if (a < 0.003) discard;
        gl_FragColor = vec4(vec3(0.85, 0.92, 1.0), a);
      }
    `,
  });
  const glints = new THREE.Points(glintGeo, glintMat);
  glints.frustumCulled = false;

  // establish the chosen fall before the first frame
  applyDensity();

  return { points, glints, update, setDensity, setSpread };
}