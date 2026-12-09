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
    position: new THREE.Vector3(6.8, 3.6, 8.8),
    target: new THREE.Vector3(0, 1.7, 0),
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
  dispose(): void;
}

const IDLE_DELAY = 2.2;
const DRIFT_SPEED = 0.16; // deg-ish per update tick, very subtle
const AUTO_ORBIT_SPEED = 0.55;
const TRANSITION_SECONDS = 1.4;

export function createCameraRig(camera: THREE.PerspectiveCamera, dom: HTMLElement): CameraRig {
  const controls = new OrbitControls(camera, dom);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.rotateSpeed = 0.55;
  controls.zoomSpeed = 0.9;
  controls.panSpeed = 0.6;
  controls.minDistance = 1.1;
  controls.maxDistance = 26;
  controls.minPolarAngle = 0.06;
  controls.maxPolarAngle = 1.53;
  controls.target.copy(CAMERA_PRESETS[0]!.target);

  let interacting = false;
  let idleTime = 0;
  let autoOrbit = false;
  let drift = true;
  let activePreset: string | null = 'full';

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
  const INTRO_POS = new THREE.Vector3(1.2, 10.2, 3.4);
  const INTRO_TARGET = new THREE.Vector3(0.6, 0.6, 1.4);
  camera.position.copy(INTRO_POS);
  controls.target.copy(INTRO_TARGET);
  fromPos.copy(INTRO_POS);
  fromTarget.copy(INTRO_TARGET);
  toPos.copy(CAMERA_PRESETS[0]!.position);
  toTarget.copy(CAMERA_PRESETS[0]!.target);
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
    const preset = CAMERA_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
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
    dispose,
  };
}