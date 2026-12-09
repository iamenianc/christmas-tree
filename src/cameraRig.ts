import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export interface CameraPreset {
  id: string;
  label: string;
  position: THREE.Vector3;
  target: THREE.Vector3;
}

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'full',
    label: 'Full',
    // pulled back and raised, aimed a little toward the snow message so the
    // writing is viewed at a steeper angle (less foreshortened) and stays legible
    position: new THREE.Vector3(8.0, 6.8, 10.8),
    target: new THREE.Vector3(0.4, 1.2, 1.0),
  },
  {
    id: 'star',
    label: 'Star',
    position: new THREE.Vector3(1.1, 6.6, 3.6),
    target: new THREE.Vector3(0, 5.5, 0),
  },
  {
    id: 'ornaments',
    label: 'Ornaments',
    position: new THREE.Vector3(1.9, 2.9, 2.7),
    target: new THREE.Vector3(0.1, 2.3, 0),
  },
  {
    id: 'gifts',
    label: 'Gifts',
    position: new THREE.Vector3(3.6, 1.6, 4.4),
    target: new THREE.Vector3(0, 0.55, 0),
  },
];

export interface CameraRig {
  controls: OrbitControls;
  update(dt: number, elapsed: number): void;
  goTo(presetId: string): void;
  setAutoOrbit(enabled: boolean): void;
  setDrift(enabled: boolean): void;
  getActivePreset(): string | null;
  /** Re-apply device/orientation framing; only moves the camera pre-interaction. */
  refit(): void;
  dispose(): void;
}

const IDLE_DELAY = 2.2;
const DRIFT_SPEED = 0.16; // deg-ish per update tick, very subtle
const AUTO_ORBIT_SPEED = 0.55;
const TRANSITION_SECONDS = 1.4;

// Distance of the default preset from its target; the framing fit-scale is
// expressed relative to it so portrait phones / narrow windows pull back
// enough to keep the whole tree AND the snow message in frame.
const BASE_DIST = 13.6; // |full preset position - target|
const SCENE_WIDTH = 8.0; // metres of horizontal coverage we must guarantee
const FOV_V = 46;

function computeFitScale(): number {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  const tanH =
    Math.tan((FOV_V / 2) * (Math.PI / 180)) * Math.max(0.2, aspect);
  let scale = SCENE_WIDTH / 2 / Math.max(0.05, tanH) / BASE_DIST;
  scale = Math.max(1, Math.min(2.4, scale));
  // touch devices get a little extra breathing room
  if (window.matchMedia('(pointer: coarse)').matches) {
    scale = Math.min(2.4, scale * 1.1);
  }
  return scale;
}

export function createCameraRig(camera: THREE.PerspectiveCamera, dom: HTMLElement): CameraRig {
  const controls = new OrbitControls(camera, dom);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.rotateSpeed = 0.55;
  controls.zoomSpeed = 0.9;
  controls.panSpeed = 0.6;
  controls.minDistance = 1.1;
  controls.maxDistance = 120;
  controls.minPolarAngle = 0.06;
  controls.maxPolarAngle = 1.53;
  controls.target.copy(CAMERA_PRESETS[0]!.target);

  let interacting = false;
  let idleTime = 0;
  let autoOrbit = false;
  let drift = true;
  let activePreset: string | null = 'full';
  let userInteracted = false;
  let fitScale = computeFitScale();
  const scaledPreset = (p: CameraPreset): CameraPreset => ({
    ...p,
    position: p.position
      .clone()
      .sub(p.target)
      .multiplyScalar(fitScale)
      .add(p.target),
  });

  let transitionT = 1;
  let transitionSeconds = TRANSITION_SECONDS;
  const fromPos = new THREE.Vector3();
  const fromTarget = new THREE.Vector3();
  let toPos = new THREE.Vector3();
  let toTarget = new THREE.Vector3();

  // launch cinematic: start over the treetop, sweep down into the full view
  // so the tree and the snow message come into frame together. Any pointer
  // down hands control back at the current pose.
  const INTRO_SECONDS = 5;
  const INTRO_POS = new THREE.Vector3(2.2, 16, 6.5);
  const INTRO_TARGET = new THREE.Vector3(0.8, 0.4, 1.6);
  camera.position.copy(INTRO_POS);
  controls.target.copy(INTRO_TARGET);
  const introEnd = scaledPreset(CAMERA_PRESETS[0]!);
  fromPos.copy(INTRO_POS);
  fromTarget.copy(INTRO_TARGET);
  toPos.copy(introEnd.position);
  toTarget.copy(introEnd.target);
  transitionT = 0;
  transitionSeconds = INTRO_SECONDS;
  controls.enabled = false;
  dom.addEventListener(
    'pointerdown',
    () => {
      controls.enabled = true;
      transitionT = 1;
    },
    { once: true },
  );

  controls.addEventListener('start', () => {
    userInteracted = true;
    interacting = true;
    idleTime = 0;
    transitionT = 1; // user takes over immediately
    activePreset = null;
  });
  controls.addEventListener('end', () => {
    interacting = false;
    idleTime = 0;
  });

  const goTo = (presetId: string): void => {
    const found = CAMERA_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    const preset = scaledPreset(found);
    fromPos.copy(camera.position);
    fromTarget.copy(controls.target);
    toPos.copy(preset.position);
    toTarget.copy(preset.target);
    transitionT = 0;
    transitionSeconds = TRANSITION_SECONDS;
    activePreset = presetId;
    interacting = false;
    idleTime = 0;
  };

  const smoothstep = (t: number): number => t * t * (3 - 2 * t);

  const update = (dt: number, elapsed: number): void => {
    if (!interacting) idleTime += dt;

    if (transitionT < 1) {
      transitionT = Math.min(1, transitionT + dt / transitionSeconds);
      const e = smoothstep(transitionT);
      camera.position.lerpVectors(fromPos, toPos, e);
      controls.target.lerpVectors(fromTarget, toTarget, e);
      controls.update();
      if (transitionT >= 1) controls.enabled = true;
      return;
    }

    // idle drift + auto-orbit: OrbitControls only auto-rotates while idle,
    // so user input always wins instantly with no fighting.
    const idleEnough = idleTime > IDLE_DELAY;
    controls.autoRotate = !interacting && (autoOrbit || (drift && idleEnough));
    controls.autoRotateSpeed = autoOrbit ? AUTO_ORBIT_SPEED : DRIFT_SPEED;

    // keep the pivot inside the scene so panning cannot get lost
    controls.target.y = THREE.MathUtils.clamp(controls.target.y, 0.1, 6.5);
    const tr = Math.hypot(controls.target.x, controls.target.z);
    if (tr > 6) {
      controls.target.x *= 6 / tr;
      controls.target.z *= 6 / tr;
    }

    controls.update();
    void elapsed;
  };

  const refit = (): void => {
    fitScale = computeFitScale();
    if (userInteracted) return;
    const active =
      CAMERA_PRESETS.find((p) => p.id === activePreset) ?? CAMERA_PRESETS[0]!;
    const sp = scaledPreset(active);
    camera.position.copy(sp.position);
    controls.target.copy(sp.target);
  };

  const dispose = (): void => {
    controls.dispose();
  };

  return {
    controls,
    update,
    goTo,
    setAutoOrbit: (enabled: boolean): void => {
      autoOrbit = enabled;
    },
    setDrift: (enabled: boolean): void => {
      drift = enabled;
    },
    getActivePreset: (): string | null => activePreset,
    refit,
    dispose,
  };
}