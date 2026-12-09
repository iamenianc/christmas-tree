import * as THREE from 'three';
import { makePlanetMesh, makeSnowBody, makePedestal } from './planet';
import { mulberry32 } from './tree';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export type LightingMode = 'dusk' | 'night' | 'festive';

interface ModeParams {
  sky: string;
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
    fog: 26,
    hemiSky: '#41528c',
    hemiGround: '#141c30',
    hemiIntensity: 0.55,
    ambient: 0.22,
    moon: 0.5,
    bloom: 0.52,
  },
  night: {
    sky: '#05081a',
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
  /** Widen the snow field toward the glass as the globe reveal ramps up. */
  setSnowSpread(t: number): void;
  dispose(): void;
}

// [near, far] at the default camera distance; both slide back with zoom-out
const MODE_FOG: Record<LightingMode, [number, number]> = {
  dusk: [14, 26],
  night: [10, 20],
  festive: [18, 32],
};

// Three size tiers of stars over the whole upper hemisphere. fog:false is
// essential — at 58 m the scene fog would otherwise erase the entire sky.
function makeStarLayer(
  count: number,
  size: number,
  opacity: number,
  color: number,
  seed: number,
): THREE.Points {
  const srnd = mulberry32(seed);
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const theta = srnd() * Math.PI * 2;
    const phi = Math.acos(srnd()); // uniform over the hemisphere, not a zenith cap
    const r = 58;
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = Math.max(2, r * Math.cos(phi));
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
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

function makeMoon(): THREE.Group {
  const group = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.SphereGeometry(2.3, 24, 18),
    new THREE.MeshBasicMaterial({ color: 0xf2eeda, fog: false }),
  );
  group.add(disc);
  // a few shallow craters so it isn't a plain ball
  const craterMat = new THREE.MeshBasicMaterial({ color: 0xdcd6bd, fog: false });
  const craters: Array<[number, number, number, number]> = [
    [0.9, 0.7, 0.5, 0.55],
    [-0.6, -0.4, 1.9, 0.4],
    [0.2, -1.1, 0.8, 0.3],
    [-1.0, 0.8, -0.6, 0.35],
  ];
  for (const [x, y, z, r] of craters) {
    const crater = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), craterMat);
    crater.position.set(x, y, z).normalize().multiplyScalar(2.32);
    crater.scale.set(1, 1, 0.35);
    crater.lookAt(0, 0, 0);
    group.add(crater);
  }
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
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(MODES.dusk.sky);
  scene.fog = new THREE.Fog(MODES.dusk.sky, 14, MODES.dusk.fog);

  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 140);
  camera.position.set(6.8, 3.6, 8.8);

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
  scene.add(moon);

  scene.add(makeStarField());

  // moon on the view axis of the default camera, with its halo
  const moonBody = makeMoon();
  // offset laterally so the tree top doesn't eclipse it from the default view
  moonBody.position.set(-38, 15, -30);
  scene.add(moonBody);

  // snowy ground with faint speckle so the big field isn't blank plastic
  const srnd = mulberry32(77);
  const speckle = document.createElement('canvas');
  speckle.width = 256;
  speckle.height = 256;
  const sctx = speckle.getContext('2d')!;
  sctx.fillStyle = '#ffffff';
  sctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const g = 232 + Math.floor(srnd() * 22);
    sctx.fillStyle = `rgb(${g},${g + 6},${g + 14})`;
    sctx.fillRect(Math.floor(srnd() * 256), Math.floor(srnd() * 256), 2, 2);
  }
  const speckleTex = new THREE.CanvasTexture(speckle);
  speckleTex.wrapS = THREE.RepeatWrapping;
  speckleTex.wrapT = THREE.RepeatWrapping;
  speckleTex.repeat.set(10, 10);
  speckleTex.colorSpace = THREE.SRGBColorSpace;
  const ground = makePlanetMesh(
    new THREE.MeshLambertMaterial({ color: 0xdfe9f6, map: speckleTex }),
  );
  // snow mass + walkable cap share one spread group so zoom-out can widen
  // the snow toward the glass wall without moving anything vertically
  const snowBody = makeSnowBody(ground.material as THREE.Material);
  (snowBody.material as THREE.Material).side = THREE.DoubleSide;
  const snowSpread = new THREE.Group();
  snowSpread.add(ground, snowBody);
  scene.add(snowSpread);
  const pedestal = makePedestal(
    new THREE.MeshLambertMaterial({ color: 0x4a3527, side: THREE.DoubleSide }),
  );
  scene.add(pedestal);

  let snowSpreadT = 0;
  const setSnowSpread = (t: number): void => {
    snowSpreadT = Math.max(0, Math.min(1, t));
    const s = 1 + 0.05 * snowSpreadT;
    snowSpread.scale.set(s, 1, s);
  };

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), MODES.dusk.bloom, 0.55, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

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
    (scene.fog as THREE.Fog).color.set(p.sky);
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
    composer.render();
  };

  const setQualityStage = (stage: number): void => {
    if (stage >= 1) renderer.setPixelRatio(1);
    if (stage >= 2) bloom.enabled = false;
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
    setSnowSpread,
    dispose,
  };
}