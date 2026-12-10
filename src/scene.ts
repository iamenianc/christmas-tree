import * as THREE from 'three';
import { makePlanetMesh, makeBase, DOME_R, SEAM_Y } from './planet';
import { mulberry32 } from './tree';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  moonTexture,
  snowBumpTexture,
  snowColorTexture,
} from './textures';
import { createLandscape } from './landscape';

export type LightingMode = 'dusk' | 'night' | 'festive';

interface ModeParams {
  sky: string;
  zenith: string;
  horizon: string;
  fog: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  ambient: number;
  moon: number;
  bloom: number;
}

const MODES: Record<LightingMode, ModeParams> = {
  dusk: {
    sky: '#101a3a',
    zenith: '#070d22',
    horizon: '#33456f',
    fog: 30,
    hemiSky: '#41528c',
    hemiGround: '#141c30',
    hemiIntensity: 0.62,
    ambient: 0.28,
    moon: 0.5,
    bloom: 0.52,
  },
  night: {
    sky: '#05081a',
    zenith: '#02040d',
    horizon: '#131d3d',
    fog: 20,
    hemiSky: '#1c2547',
    hemiGround: '#080b16',
    hemiIntensity: 0.26,
    ambient: 0.1,
    moon: 0.28,
    bloom: 0.8,
  },
  festive: {
    sky: '#1b2f55',
    zenith: '#102043',
    horizon: '#4a6294',
    fog: 32,
    hemiSky: '#8fa2d6',
    hemiGround: '#2a3247',
    hemiIntensity: 0.85,
    ambient: 0.38,
    moon: 0.7,
    bloom: 0.5,
  },
};

export interface TreeScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  setLightingMode(mode: LightingMode): void;
  resize(width: number, height: number): void;
  render(): void;
  /** Adaptive quality for slow devices: 1 = cap pixel ratio, 2 = drop bloom, 3 = render below native. */
  setQualityStage(stage: number): void;
  /** Keep the fog starting beyond the tree however far the camera pulls back. */
  setFogForDistance(dist: number): void;
  dispose(): void;
}

// [near, far] at the default camera distance; both slide back with zoom-out
const MODE_FOG: Record<LightingMode, [number, number]> = {
  dusk: [17, 30],
  night: [10, 20],
  festive: [18, 32],
};

// Three size tiers of stars placed exactly on the glass dome (same centre,
// same hemisphere), so they read as embedded in the glass. fog:false keeps
// them visible at any camera distance.
function makeStarLayer(
  count: number,
  size: number,
  opacity: number,
  color: number,
  seed: number,
): THREE.Points {
  const srnd = mulberry32(seed);
  const positions = new Float32Array(count * 3);
  const r = DOME_R - 0.02;
  for (let i = 0; i < count; i++) {
    const theta = srnd() * Math.PI * 2;
    // uniform over the hemisphere; keep just above the seam so none sink into the base
    const cosPhi = 0.015 + srnd() * 0.985;
    const sinPhi = Math.sqrt(1 - cosPhi * cosPhi);
    positions[i * 3] = r * sinPhi * Math.cos(theta);
    positions[i * 3 + 1] = SEAM_Y + r * cosPhi;
    positions[i * 3 + 2] = r * sinPhi * Math.sin(theta);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color,
    size,
    sizeAttenuation: false,
    transparent: true,
    opacity,
    depthWrite: false,
    fog: false,
  });
  return new THREE.Points(geometry, material);
}

function makeStarField(): THREE.Group {
  const group = new THREE.Group();
  group.add(makeStarLayer(900, 1.4, 0.45, 0xcfd8ee, 11));
  group.add(makeStarLayer(260, 2.4, 0.7, 0xe6ecff, 12));
  group.add(makeStarLayer(46, 3.6, 0.95, 0xfff4d8, 13));
  return group;
}

function makeSky(): {
  mesh: THREE.Mesh;
  uniforms: {
    uZenith: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uMoonDir: { value: THREE.Vector3 };
  };
} {
  const uniforms = {
    uZenith: { value: new THREE.Color(MODES.dusk.zenith) },
    uHorizon: { value: new THREE.Color(MODES.dusk.horizon) },
    uMoonDir: {
      value: new THREE.Vector3(-38, 15 - SEAM_Y, -30).normalize(),
    },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uMoonDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        float t = smoothstep(-0.08, 0.7, h);
        vec3 col = mix(uHorizon, uZenith, t);
        // warm lift around the moon, coolest opposite it
        float m = pow(max(dot(d, normalize(uMoonDir)), 0.0), 10.0);
        col += vec3(0.16, 0.13, 0.09) * m;
        float low = 1.0 - smoothstep(-0.35, 0.0, h);
        col = mix(col, uZenith * 0.55, low);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(180, 40, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return { mesh, uniforms };
}

function makeMoon(): THREE.Group {
  const group = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.SphereGeometry(2.3, 24, 18),
    new THREE.MeshBasicMaterial({ map: moonTexture(), fog: false }),
  );
  group.add(disc);
  // soft halo
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
  g.addColorStop(0, 'rgba(244,240,222,0.55)');
  g.addColorStop(0.35, 'rgba(220,220,200,0.18)');
  g.addColorStop(1, 'rgba(200,205,190,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const haloTex = new THREE.CanvasTexture(c);
  haloTex.colorSpace = THREE.SRGBColorSpace;
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      fog: false,
    }),
  );
  halo.scale.setScalar(14);
  group.add(halo);
  return group;
}

export function createTreeScene(canvas: HTMLCanvasElement): TreeScene {
  const fastVerify = new URLSearchParams(window.location.search).has('fast');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(fastVerify ? 0.8 : Math.min(window.devicePixelRatio, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(MODES.dusk.sky);
  scene.fog = new THREE.Fog(MODES.dusk.horizon, 17, MODES.dusk.fog);

  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 300);
  camera.position.set(8.0, 6.8, 10.8);

  // gradient sky dome follows the camera; scene.background stays as the
  // fog-matched fallback colour
  const sky = makeSky();
  scene.add(sky.mesh);

  // environment for reflective ornaments
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.06).texture;
  scene.environmentIntensity = 0.22;

  const hemi = new THREE.HemisphereLight(MODES.dusk.hemiSky, MODES.dusk.hemiGround, MODES.dusk.hemiIntensity);
  scene.add(hemi);
  const ambient = new THREE.AmbientLight(0xb9c6ff, MODES.dusk.ambient);
  scene.add(ambient);
  const moon = new THREE.DirectionalLight(0xa9bcff, MODES.dusk.moon);
  // aligned with the visible moon so highlights read as moonlight
  moon.position.set(-26, 12, -21);
  moon.castShadow = true;
  moon.shadow.mapSize.set(fastVerify ? 1024 : 2048, fastVerify ? 1024 : 2048);
  moon.shadow.camera.left = -20;
  moon.shadow.camera.right = 20;
  moon.shadow.camera.top = 20;
  moon.shadow.camera.bottom = -20;
  moon.shadow.camera.near = 1;
  moon.shadow.camera.far = 90;
  moon.shadow.bias = -0.0005;
  moon.shadow.normalBias = 0.04;
  moon.shadow.radius = 4;
  scene.add(moon);
  scene.add(moon.target);
  // faint warm fill from the cottage side keeps shadows from going dead black
  const warmFill = new THREE.DirectionalLight(0xffd9ad, 0.16);
  warmFill.position.set(8, 10, 6);
  scene.add(warmFill);

  const starField = makeStarField();
  scene.add(starField);
  const starMats: Array<{ mat: THREE.PointsMaterial; base: number; phase: number }> = [];
  starField.traverse((o) => {
    const pts = o as THREE.Points;
    if ((pts as unknown as { isPoints?: boolean }).isPoints) {
      const mat = pts.material as THREE.PointsMaterial;
      starMats.push({ mat, base: mat.opacity, phase: starMats.length * 1.7 });
    }
  });

  // moon on the view axis of the default camera, with its halo — parked WAY
  // out past the glass so it reads as thousands of miles off instead of
  // sitting on the dome. Extends along the ray from the default camera
  // through the old pinned spot (framing unchanged) at 170 m camera
  // distance; worst-case orbit separation (~277 m) stays inside the far
  // plane (300). Scale grows with distance so disc and halo keep their
  // apparent size, shrunk a touch for an extra depth cue.
  const moonBody = makeMoon();
  const moonDir = new THREE.Vector3(-38, 15 - SEAM_Y, -30).normalize();
  const moonAnchor = moonDir.multiplyScalar(DOME_R - 2.5);
  moonAnchor.y += SEAM_Y; // world spot of the old "pinned just inside the dome"
  const camBase = camera.position.clone(); // the 'full' preset set above
  const moonRay = moonAnchor.sub(camBase);
  const MOON_DIST = 170;
  const moonScale = 0.75 * 0.9 * (MOON_DIST / moonRay.length());
  moonBody.position
    .copy(camBase)
    .add(moonRay.clone().normalize().multiplyScalar(MOON_DIST));
  moonBody.scale.setScalar(moonScale);
  scene.add(moonBody);
  // the sky gradient's warm lift tracks the moon's real direction now
  sky.uniforms.uMoonDir.value
    .copy(moonBody.position)
    .sub(camBase)
    .normalize();

  // snowy ground: layered albedo + fine bump so it reads as snow, not plastic
  const snowMap = snowColorTexture();
  snowMap.repeat.set(12, 12);
  const snowBump = snowBumpTexture();
  snowBump.repeat.set(44, 44);
  const ground = makePlanetMesh(
    new THREE.MeshLambertMaterial({
      color: 0xf5f8fc,
      map: snowMap,
      bumpMap: snowBump,
      bumpScale: 0.055,
    }),
  );
  ground.receiveShadow = true;
  scene.add(ground);
  const landscape = createLandscape();
  landscape.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
  scene.add(landscape);
  const base = makeBase(
    new THREE.MeshLambertMaterial({ color: 0x4a3527, side: THREE.DoubleSide }),
  );
  base.receiveShadow = true;
  scene.add(base);

  const composer = new EffectComposer(renderer);
  // MSAA on the offscreen targets keeps edges clean through the bloom chain
  composer.renderTarget1.samples = fastVerify ? 0 : 4;
  composer.renderTarget2.samples = fastVerify ? 0 : 4;
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), MODES.dusk.bloom, 0.62, 0.78);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  // gentle vignette + a touch of saturation after tone mapping
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uAmount: { value: 0.32 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float uAmount;
      varying vec2 vUv;
      void main() {
        vec4 c = texture2D(tDiffuse, vUv);
        float d = distance(vUv, vec2(0.5));
        float vig = 1.0 - smoothstep(0.35, 0.85, d) * uAmount;
        c.rgb *= vig;
        float luma = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
        c.rgb = mix(vec3(luma), c.rgb, 1.05);
        gl_FragColor = c;
      }
    `,
  });
  composer.addPass(grade);

  let fogMode: LightingMode = 'dusk';
  let fogDist = 11;
  const applyFog = (): void => {
    const [n, f] = MODE_FOG[fogMode];
    const extra = Math.max(0, fogDist - 11);
    const fog = scene.fog as THREE.Fog;
    fog.near = n + extra;
    fog.far = f + extra * 1.6;
  };
  const setFogForDistance = (dist: number): void => {
    fogDist = dist;
    applyFog();
  };

  const setLightingMode = (mode: LightingMode): void => {
    const p = MODES[mode];
    (scene.background as THREE.Color).set(p.sky);
    (scene.fog as THREE.Fog).color.set(p.horizon);
    sky.uniforms.uZenith.value.set(p.zenith);
    sky.uniforms.uHorizon.value.set(p.horizon);
    fogMode = mode;
    applyFog();
    hemi.color.set(p.hemiSky);
    hemi.groundColor.set(p.hemiGround);
    hemi.intensity = p.hemiIntensity;
    ambient.intensity = p.ambient;
    moon.intensity = p.moon;
    bloom.strength = p.bloom;
  };

  let lastWidth = 1;
  let lastHeight = 1;
  const resize = (width: number, height: number): void => {
    lastWidth = width;
    lastHeight = height;
    renderer.setSize(width, height, false);
    composer.setSize(width, height);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
  };

  const render = (): void => {
    sky.mesh.position.copy(camera.position);
    const t = performance.now() * 0.001;
    for (const s of starMats) {
      s.mat.opacity = s.base * (0.82 + 0.18 * Math.sin(t * 0.9 + s.phase));
    }
    composer.render();
  };

  const setQualityStage = (stage: number): void => {
    if (stage >= 1) renderer.setPixelRatio(1);
    if (stage >= 2) {
      bloom.enabled = false;
      renderer.shadowMap.enabled = false;
      moon.castShadow = false;
    }
    if (stage >= 3) renderer.setPixelRatio(0.66);
    resize(lastWidth, lastHeight);
  };

  const dispose = (): void => {
    composer.dispose();
    pmrem.dispose();
    renderer.dispose();
  };

  return {
    scene,
    camera,
    renderer,
    setLightingMode,
    resize,
    render,
    setQualityStage,
    setFogForDistance,
    dispose,
  };
}