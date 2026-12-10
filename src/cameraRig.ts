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
  /** Start the launch dive; called once the first frames are on screen. */
  beginIntro(): void;
  dispose(): void;
}

const IDLE_DELAY = 2.2;
// thumbs pause between gestures far more than mice do; on touch devices the
// idle drift waits this long before it starts moving the view on its own
const TOUCH_IDLE_DELAY = 4.5;
const DRIFT_SPEED = 0.16; // deg-ish per update tick, very subtle
const AUTO_ORBIT_SPEED = 0.55;
const TRANSITION_SECONDS = 1.4;
const PAN_SPEED = 0.9; // camera-truck speed, scaled by pivot distance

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
  // Touch devices get an ergonomics pass: swipes TRAVEL, they don't pivot.
  // One finger pans map-style (every touch gesture translates, so however the
  // fingers land the view slides instead of spinning); two fingers pan AND
  // pinch-zoom together. Faster trucks, tighter damping tail, slowed dolly so
  // incidental pinch drift during a swipe doesn't fight the pan.
  const isTouch = window.matchMedia('(pointer: coarse)').matches;
  controls.enableDamping = true;
  controls.dampingFactor = isTouch ? 0.22 : 0.065;
  controls.rotateSpeed = isTouch ? 0.9 : 0.55;
  controls.zoomSpeed = isTouch ? 0.6 : 0.9;
  controls.panSpeed = isTouch ? 2.8 : 0.6;
  controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
  // ground-plane panning: drags travel along the ground instead of slamming
  // into the pivot-height clamp
  controls.screenSpacePanning = false;
  controls.minDistance = 1.1;
  controls.maxDistance = 120;
  controls.minPolarAngle = 0.06;
  controls.maxPolarAngle = 1.53;
  controls.target.copy(CAMERA_PRESETS[0]!.target);

  let interacting = false;
  let pointerHeld = false;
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

  // launch cinematic: start at maximum zoom-out with the glass shell revealed,
  // dive into the full view so the tree and the snow message come into frame.
  // Any pointer down hands control back at the current pose.
  const INTRO_SECONDS = 3.2;
  // launch: start at maximum zoom-out — far enough that the glass snow-globe
  // shell is revealed — then dive fast and smooth into the full preset,
  // banking the horizon slightly mid-move for a touch of tilt
  const introEnd = scaledPreset(CAMERA_PRESETS[0]!);
  const endOffset = introEnd.position.clone().sub(introEnd.target);
  const azEnd = Math.atan2(endOffset.x, endOffset.z);
  const startElev = 0.62;
  const startAz = azEnd + 0.45;
  const startDist = 105;
  const INTRO_POS = introEnd.target
    .clone()
    .add(
      new THREE.Vector3(
        Math.sin(startAz) * Math.cos(startElev),
        Math.sin(startElev),
        Math.cos(startAz) * Math.cos(startElev),
      ).multiplyScalar(startDist),
    );
  const INTRO_TARGET = introEnd.target.clone();
  camera.position.copy(INTRO_POS);
  controls.target.copy(INTRO_TARGET);
  let introActive = false;
  const viewDir = new THREE.Vector3();
  const bankQuat = new THREE.Quaternion();
  // scratch for the post-update pivot clamp (no per-frame allocation)
  const preClampTarget = new THREE.Vector3();
  const clampDelta = new THREE.Vector3();
  const endIntro = (): void => {
    introActive = false;
    camera.up.set(0, 1, 0);
  };
  // the dive waits for the first rendered frames: on slow devices shader
  // warm-up would otherwise play the cinematic over a black screen
  let introDone = false;
  const beginIntro = (): void => {
    // one-shot: the frame loop may call this repeatedly (quality sampler
    // resets its frame counter), and a second dive mid-flight would jump
    if (userInteracted || introDone) return;
    introDone = true;
    const introEnd2 = scaledPreset(CAMERA_PRESETS[0]!);
    // explicit start pose: refit may have snapped the camera already, and the
    // dive must begin at maximum zoom-out regardless
    fromPos.copy(INTRO_POS);
    fromTarget.copy(INTRO_TARGET);
    toPos.copy(introEnd2.position);
    toTarget.copy(introEnd2.target);
    transitionT = 0;
    transitionSeconds = INTRO_SECONDS;
    introActive = true;
    controls.enabled = false;
    dom.addEventListener(
      'pointerdown',
      () => {
        controls.enabled = true;
        transitionT = 1;
        endIntro();
      },
      { once: true },
    );
  };

  controls.addEventListener('start', () => {
    userInteracted = true;
    interacting = true;
    pointerHeld = true;
    idleTime = 0;
    transitionT = 1; // user takes over immediately
    activePreset = null;
  });
  controls.addEventListener('end', () => {
    pointerHeld = false;
    interacting = false;
    idleTime = 0;
  });

  // ---- WASD panning ----
  // trucks camera AND pivot together along the view's ground plane, so the
  // view direction never changes — pure translate, OrbitControls still owns
  // rotation/zoom. Keys count as user input: they cancel an in-flight
  // transition and suppress drift/auto-orbit while held.
  const PAN_KEYS = new Set(['w', 'a', 's', 'd']);
  const keys = new Set<string>();
  let keysActive = false;
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (!PAN_KEYS.has(k)) return;
    keys.add(k);
    userInteracted = true;
    idleTime = 0;
    activePreset = null;
    if (transitionT < 1) {
      transitionT = 1; // keys hand control back, like a pointer down
      controls.enabled = true;
      endIntro();
    }
  };
  const onKeyUp = (e: KeyboardEvent): void => {
    keys.delete(e.key.toLowerCase());
  };
  const onBlur = (): void => {
    keys.clear();
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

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
    // WASD pan: translate camera and pivot along the ground-projected view
    const panDir = new THREE.Vector3();
    if (keys.size > 0) {
      keysActive = true;
      interacting = true;
      idleTime = 0;
      const fwd = new THREE.Vector3().subVectors(controls.target, camera.position).setY(0);
      if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
      fwd.normalize();
      // screen-right = fwd × up, ground-projected: facing +Z, right is -X
      const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
      if (keys.has('w')) panDir.add(fwd);
      if (keys.has('s')) panDir.sub(fwd);
      if (keys.has('d')) panDir.add(right);
      if (keys.has('a')) panDir.sub(right);
    } else if (keysActive) {
      keysActive = false;
      interacting = pointerHeld; // keys released; keep interacting if dragging
    }
    if (panDir.lengthSq() > 1e-6) {
      panDir.normalize();
      // speed scales with pivot distance so far views pan over ground fast
      // and close-ups stay precise
      const move =
        PAN_SPEED * Math.max(0.5, camera.position.distanceTo(controls.target)) * dt;
      camera.position.addScaledVector(panDir, move);
      controls.target.addScaledVector(panDir, move);
    }

    if (!interacting) idleTime += dt;

    if (transitionT < 1) {
      transitionT = Math.min(1, transitionT + dt / transitionSeconds);
      const e = smoothstep(transitionT);
      camera.position.lerpVectors(fromPos, toPos, e);
      controls.target.lerpVectors(fromTarget, toTarget, e);
      if (introActive) {
        // bank the horizon mid-dive so the zoom-in carries a little tilt
        const bank = 0.1 * Math.sin(Math.PI * transitionT);
        viewDir.copy(controls.target).sub(camera.position).normalize();
        bankQuat.setFromAxisAngle(viewDir, bank);
        camera.up.set(0, 1, 0).applyQuaternion(bankQuat);
      }
      controls.update();
      if (transitionT >= 1) {
        controls.enabled = true;
        if (introActive) endIntro();
      }
      return;
    }

    // idle drift + auto-orbit: OrbitControls only auto-rotates while idle,
    // so user input always wins instantly with no fighting.
    const idleEnough = idleTime > (isTouch ? TOUCH_IDLE_DELAY : IDLE_DELAY);
    controls.autoRotate = !interacting && (autoOrbit || (drift && idleEnough));
    controls.autoRotateSpeed = autoOrbit ? AUTO_ORBIT_SPEED : DRIFT_SPEED;

    controls.update();

    // keep the pivot inside the scene so panning cannot get lost — the radius
    // spans the whole action zone (snow fight + reload pile sit at r <= 23.4).
    // Clamp AFTER update() and shift the camera by the same delta: the
    // camera->target axis stays rigid, so panning slides along the invisible
    // wall instead of converting into a pivot.
    preClampTarget.copy(controls.target);
    controls.target.y = THREE.MathUtils.clamp(controls.target.y, 0.1, 6.5);
    const tr = Math.hypot(controls.target.x, controls.target.z);
    if (tr > 26) {
      controls.target.x *= 26 / tr;
      controls.target.z *= 26 / tr;
    }
    camera.position.add(clampDelta.subVectors(controls.target, preClampTarget));
    void elapsed;
  };

  const refit = (): void => {
    fitScale = computeFitScale();
    if (userInteracted || introActive) return;
    const active =
      CAMERA_PRESETS.find((p) => p.id === activePreset) ?? CAMERA_PRESETS[0]!;
    const sp = scaledPreset(active);
    camera.position.copy(sp.position);
    controls.target.copy(sp.target);
  };

  const dispose = (): void => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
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
    beginIntro,
    dispose,
  };
}