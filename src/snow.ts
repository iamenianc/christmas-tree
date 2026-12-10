import * as THREE from 'three';
import { DOME_R, SEAM_Y, surfaceY } from './planet';

export type SnowDensity = 'off' | 'light' | 'medium' | 'heavy';

/** Default flake density; the fall starts as a light whisper by default. */
export const DEFAULT_SNOW_DENSITY: SnowDensity = 'light';

export interface Snowfall {
  points: THREE.Points;
  glints: THREE.Points;
  update(dt: number, elapsed: number): void;
  /** Flake density preset; off hides the whole snow system. */
  setDensity(level: SnowDensity): void;
  /** 0 = compact cloud around the tree, 1 = fills the whole glass dome. */
  setSpread(t: number): void;
  /** Viewport height in device pixels; drives point-sprite scaling. */
  setSize(heightPx: number): void;
  /** Keep flake aerial perspective synced with the scene fog. */
  setFog(near: number, far: number, color: THREE.Color): void;
  /** 0..1 appearance gate: the fall stays hidden while viewing from afar. */
  setAppear(t: number): void;
}

// Fewer, larger, slower flakes read far better than a dense mist of tiny
// ones: the eye catches motion and size at near-zero contrast, so every
// flake is a soft streak with a bright core instead of a dot, split into
// three depth layers (near heroes / mid field / far dust).
const COUNT = 4000;
/** Fraction of the full flake pool drawn at the near view, per preset. */
const DENSITY_NEAR_FRAC: Record<SnowDensity, number> = {
  off: 0,
  light: 0.3,
  medium: 0.6,
  heavy: 0.95,
};
const HEIGHT = 20;
const RADIUS = 22;
const HEIGHT_FAR = 30;
const RADIUS_FAR = 36;

// Layer mix by golden-ratio index: any draw-range prefix keeps the ratio.
const GOLDEN = 0.6180339887498949;
const NEAR_CUT = 0.07;
const MID_CUT = 0.35;

// The cottage sits at this world offset; flakes crossing it read against
// its dark gingerbread walls instead of the bright field behind.
const HOUSE_X = 2.5;
const HOUSE_Z = -14.3;
/** Foliage ends here; above it the backdrop is sky, not tree. */
const TREE_TOP = 5.2;

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function createSnow(radiusAt?: (y: number) => number): Snowfall {
  const positions = new Float32Array(COUNT * 3);
  const velocities = new Float32Array(COUNT * 3);
  const shades = new Float32Array(COUNT);
  const sizes = new Float32Array(COUNT);
  const stretches = new Float32Array(COUNT);
  const softs = new Float32Array(COUNT);
  const alphas = new Float32Array(COUNT);
  const speeds = new Float32Array(COUNT);
  const phases = new Float32Array(COUNT);
  const swayAmps = new Float32Array(COUNT);
  const swayFreqs = new Float32Array(COUNT);

  for (let i = 0; i < COUNT; i++) {
    const u = (i * GOLDEN) % 1;
    const layer = u < NEAR_CUT ? 0 : u < MID_CUT ? 1 : 2;
    const a = Math.random() * Math.PI * 2;
    let r: number;
    let y: number;
    if (layer === 0) {
      // near heroes live in the inner cylinder so they cross the tree and
      // the cottage from any camera angle — the foreground parallax layer;
      // area-uniform (sqrt) spacing keeps the fall dispersed, never clumped
      r = Math.sqrt(Math.random()) * 11;
      y = 1 + Math.random() * (HEIGHT - 1);
      sizes[i] = 0.46 + Math.random() * 0.2;
      softs[i] = 0.22 + Math.random() * 0.16; // slight blur: near depth of field
      alphas[i] = 0.75;
      stretches[i] = 0.7 + Math.random() * 0.3;
      speeds[i] = 1.0 + Math.random() * 0.5;
    } else if (layer === 1) {
      r =
        Math.random() < 0.68
          ? Math.sqrt(Math.random()) * 8
          : 8 + Math.sqrt(Math.random()) * (RADIUS - 8);
      y = 0.8 + Math.random() * (HEIGHT - 0.8);
      sizes[i] = 0.24 + Math.random() * 0.1;
      softs[i] = 0.04 + Math.random() * 0.06; // crisp mid field
      alphas[i] = 0.7;
      stretches[i] = 0.5 + Math.random() * 0.35;
      speeds[i] = 1.2 + Math.random() * 0.6;
    } else {
      r = Math.sqrt(Math.random()) * RADIUS;
      y = 0.6 + Math.random() * (HEIGHT - 0.6);
      sizes[i] = 0.13 + Math.random() * 0.07;
      softs[i] = 0.45 + Math.random() * 0.2; // soft distant dust
      alphas[i] = 0.45;
      stretches[i] = 0.25 + Math.random() * 0.35;
      speeds[i] = 1.4 + Math.random() * 0.7;
    }
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = Math.sin(a) * r;
    velocities[i * 3 + 1] = -speeds[i]!;
    shades[i] = 1;
    phases[i] = Math.random() * Math.PI * 2;
    swayAmps[i] = 0.12 + Math.random() * 0.22;
    swayFreqs[i] = 0.4 + Math.random() * 0.5;
  }

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const velAttr = new THREE.BufferAttribute(velocities, 3);
  const shadeAttr = new THREE.BufferAttribute(shades, 1);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  velAttr.setUsage(THREE.DynamicDrawUsage);
  shadeAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('aVel', velAttr);
  geometry.setAttribute('aShade', shadeAttr);
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aStretch', new THREE.BufferAttribute(stretches, 1));
  geometry.setAttribute('aSoft', new THREE.BufferAttribute(softs, 1));
  geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

  const fogRange = new THREE.Vector2(17, 30);
  const fogColor = new THREE.Color(1, 1, 1);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uScale: { value: 400 },
      uSizeMul: { value: 1 },
      uFogRange: { value: fogRange },
      uFogColor: { value: fogColor },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aStretch;
      attribute float aSoft;
      attribute float aAlpha;
      attribute float aShade;
      attribute vec3 aVel;
      uniform float uScale;
      uniform float uSizeMul;
      uniform vec2 uFogRange;
      varying float vStretch;
      varying float vSoft;
      varying float vAlpha;
      varying float vAngle;
      varying float vFog;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float dist = max(0.1, -mv.z);
        gl_PointSize = clamp(aSize * uSizeMul * uScale / dist, 1.5, 130.0);
        // streak axis: project the flake velocity into screen space
        // (point-coord y grows downward, view y does not)
        vec3 vd = (viewMatrix * vec4(aVel, 0.0)).xyz;
        vec2 sd = vec2(vd.x, -vd.y);
        vAngle = atan(sd.y, sd.x);
        // faster flakes carry longer streaks: motion blur scales with speed
        float spd = length(aVel);
        vStretch = aStretch * clamp(0.55 + spd * 0.4, 0.55, 1.45);
        vSoft = aSoft;
        // fade flakes that drift uncomfortably close to the lens
        vAlpha = aAlpha * aShade * smoothstep(1.1, 2.6, dist);
        vFog = smoothstep(uFogRange.x, uFogRange.y, dist);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uFogColor;
      varying float vStretch;
      varying float vSoft;
      varying float vAlpha;
      varying float vAngle;
      varying float vFog;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float ca = cos(vAngle);
        float sa = sin(vAngle);
        vec2 q = vec2(p.x * ca + p.y * sa, -p.x * sa + p.y * ca);
        // capsule streak along the motion axis, kept inside the sprite
        float T = mix(0.17, 0.09, vSoft);
        float L = min(0.14 + 0.28 * vStretch, 0.48 - T);
        float dx = max(abs(q.x) - L, 0.0);
        float d = length(vec2(dx, q.y));
        float streak = 1.0 - smoothstep(T * 0.25, T, d);
        streak *= mix(1.0, 0.62, vSoft);
        // rounded core so the flake head still reads as a flake
        float core = 1.0 - smoothstep(0.05, 0.4, length(p));
        core *= mix(0.85, 0.4, vSoft);
        float a = clamp(streak * 0.95 + core * 0.7, 0.0, 1.0) * vAlpha;
        if (a < 0.004) discard;
        // cool moonlit white, not emissive pure white: keeps the fall from glowing
        vec3 col = mix(vec3(0.84, 0.89, 0.98), uFogColor, vFog * 0.85);
        gl_FragColor = vec4(col, a);
      }
    `,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;

  let spread = 0;
  let density: SnowDensity = DEFAULT_SNOW_DENSITY;
  let appear = 0;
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
    const arr = posAttr.array as Float32Array;
    // stretch the whole field so the volume grows smoothly (no popping)
    for (let i = 0; i < COUNT; i++) {
      arr[i * 3]! *= kr;
      arr[i * 3 + 1]! *= kh;
      arr[i * 3 + 2]! *= kr;
    }
    curR = newR;
    curH = newH;
    material.uniforms.uSizeMul!.value = 1 + 0.55 * next;
    applyDensity();
  };

  const setSize = (heightPx: number): void => {
    material.uniforms.uScale!.value = Math.max(1, heightPx) * 0.5;
  };

  const setFog = (near: number, far: number, color: THREE.Color): void => {
    fogRange.set(near, far);
    // the shader outputs display-referred colour, so hand it sRGB fog
    fogColor.copy(color).convertLinearToSRGB();
  };

  const setAppear = (t: number): void => {
    appear = Math.max(0, Math.min(1, t));
    glintUniforms.uGate.value = appear;
  };

  const update = (dt: number, elapsed: number): void => {
    const arr = posAttr.array as Float32Array;
    const varr = velAttr.array as Float32Array;
    const sarr = shadeAttr.array as Float32Array;
    // slow shared wind so the whole fall drifts instead of dropping straight
    const windX = 0.22 * Math.sin(elapsed * 0.11) + 0.12 * Math.sin(elapsed * 0.043 + 2.1);
    const windZ = 0.18 * Math.cos(elapsed * 0.09 + 1.3);
    for (let i = 0; i < COUNT; i++) {
      const x0 = arr[i * 3] ?? 0;
      const y0 = arr[i * 3 + 1] ?? 0;
      const z0 = arr[i * 3 + 2] ?? 0;
      const ground = surfaceY(x0, z0);
      // What sits behind this flake? Dark foliage, the cottage or open sky
      // score 1; flat against the bright snowfield scores ~0. Visibility
      // drives both alpha and fall speed.
      const dAxis = Math.hypot(x0, z0);
      let bg = smoothstep(4.2, 6.8, y0);
      if (radiusAt) {
        const treeR = radiusAt(Math.min(y0, TREE_TOP));
        bg = Math.max(bg, 1 - smoothstep(treeR + 0.9, treeR + 3.0, dAxis));
      }
      const dHouse = Math.hypot(x0 - HOUSE_X, z0 - HOUSE_Z);
      bg = Math.max(
        bg,
        (1 - smoothstep(1.6, 3.2, dHouse)) * (1 - smoothstep(2.6, 4.2, y0)),
      );
      const groundFade = smoothstep(0.4, 2.8, y0 - ground);
      const vis = bg * groundFade;
      // drift slowly through dark backdrops, sweep quickly through washed-out
      // low air so most visible flakes belong to the tree/sky/cottage zones
      const speed = speeds[i]! * (1.35 - 0.45 * vis);
      let y = y0 - speed * dt;
      if (y < ground) y += curH;
      const ph = phases[i]!;
      const amp = swayAmps[i]!;
      const freq = swayFreqs[i]!;
      const sx = Math.sin(elapsed * freq + ph) * amp + windX;
      const sz = Math.cos(elapsed * freq * 0.83 + ph * 1.7) * amp + windZ;
      let nx = x0 + sx * dt;
      let nz = z0 + sz * dt;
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
      arr[i * 3] = nx;
      arr[i * 3 + 1] = y;
      arr[i * 3 + 2] = nz;
      varr[i * 3] = sx;
      varr[i * 3 + 1] = -speed;
      varr[i * 3 + 2] = sz;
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
        groundFade *
        (0.08 + 0.92 * bg) *
        (1 - rt) *
        (1 - rt) *
        (1 - vt) *
        (1 - dt2) *
        appear;
      sarr[i] = shade;
    }
    posAttr.needsUpdate = true;
    velAttr.needsUpdate = true;
    shadeAttr.needsUpdate = true;
    glintUniforms.uTime.value = elapsed;
  };

  // sparse sparkle where moonlight catches the snow crust
  const glintUniforms = { uTime: { value: 0 }, uGate: { value: 0 } };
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
      uniform float uGate;
      varying float vAlpha;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = min(26.0, aSize * (55.0 / max(0.1, -mv.z)));
        float s = sin(uTime * (0.8 + fract(aPhase) * 0.7) + aPhase * 6.2831);
        vAlpha = pow(max(0.0, s), 10.0) * uGate;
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

  return { points, glints, update, setDensity, setSpread, setSize, setFog, setAppear };
}