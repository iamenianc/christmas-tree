import * as THREE from 'three';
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
  dispose(): void;
}

function makeStarField(): THREE.Points {
  const count = 420;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    // upper hemisphere dome
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(Math.random() * 0.85);
    const r = 58;
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi) + 4;
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xdfe8ff,
    size: 0.16,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
  });
  return new THREE.Points(geometry, material);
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
  moon.position.set(-7, 10, -5);
  scene.add(moon);

  scene.add(makeStarField());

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
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(26, 48),
    new THREE.MeshLambertMaterial({ color: 0xdfe9f6, map: speckleTex }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0;
  scene.add(ground);

  // drifts: low snow mounds outside the dog ring (8 m) breaking the flat field
  const driftMat = new THREE.MeshLambertMaterial({ color: 0xe9f2fc });
  for (let i = 0; i < 10; i++) {
    const a = srnd() * Math.PI * 2;
    const r = 9 + srnd() * 9;
    const drift = new THREE.Mesh(
      new THREE.SphereGeometry(0.9 + srnd() * 1.2, 12, 8),
      driftMat,
    );
    drift.scale.y = 0.22;
    drift.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    scene.add(drift);
  }

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), MODES.dusk.bloom, 0.55, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const setLightingMode = (mode: LightingMode): void => {
    const p = MODES[mode];
    (scene.background as THREE.Color).set(p.sky);
    (scene.fog as THREE.Fog).color.set(p.sky);
    (scene.fog as THREE.Fog).far = p.fog;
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

  return { scene, camera, renderer, setLightingMode, resize, render, setQualityStage, dispose };
}