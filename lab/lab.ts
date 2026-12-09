/**
 * Model lab: render a single procedural actor in isolation — no tree, decor,
 * intro camera or build step. Served by the vite dev server:
 *
 *   npm run dev            # then open /lab.html
 *
 * URL params:
 *   actor=reindeer|dog|sheep   which actor to stage (default reindeer)
 *   t=8                        warm the sim up to this many seconds
 *   view=side|front|rear|top|iso|free   camera (default side; free = orbit)
 *   strip=8&span=2.4           filmstrip mode: N frames across span seconds
 *   ring=0                     hide the prance-ring / glass-rim markers
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { surfaceY } from '../src/planet';
import { createReindeer } from '../src/reindeer';
import { createDog } from '../src/dog';
import { createFlock } from '../src/sheep';

interface Actor {
  group: THREE.Group;
  update(dt: number, elapsed: number): void;
}

const params = new URLSearchParams(window.location.search);
const actorName = params.get('actor') ?? 'reindeer';
const warmTo = Number(params.get('t') ?? '8');
let view = params.get('view') ?? 'side';
const stripN = Number(params.get('strip') ?? '0');
const span = Number(params.get('span') ?? '2.4');
const showRings = params.get('ring') !== '0';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.setPixelRatio(1);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();

// Lighting: the lab exists to judge models, so the default is a neutral
// three-point studio rig — even, bright, colour-true. Dusk lighting copied
// from the app made every capture too dark to inspect. ?light=dusk restores
// the app's night mood for side-by-side comparison.
const lightMode = params.get('light') ?? 'studio';
if (lightMode === 'dusk') {
  scene.background = new THREE.Color(0x101a3a);
  const hemi = new THREE.HemisphereLight(0x41528c, 0x141c30, 0.55);
  scene.add(hemi);
  scene.add(new THREE.AmbientLight(0xb9c6ff, 0.22));
  const moon = new THREE.DirectionalLight(0xa9bcff, 0.5);
  moon.position.set(-8, 14, 6);
  scene.add(moon);
} else {
  scene.background = new THREE.Color(0x474d57);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa0a8, 0.9));
  scene.add(new THREE.AmbientLight(0xffffff, 0.35));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(4, 6, 5);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xdfe6f0, 0.9);
  fill.position.set(-5, 2.5, 3);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 1.3);
  rim.position.set(-2, 4, -6);
  scene.add(rim);
}

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);

// snow field: a plane displaced by the real planet surface
const groundGeo = new THREE.PlaneGeometry(44, 44, 110, 110);
groundGeo.rotateX(-Math.PI / 2);
{
  const pos = groundGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, surfaceY(x, z));
  }
  groundGeo.computeVertexNormals();
}
const ground = new THREE.Mesh(
  groundGeo,
  new THREE.MeshLambertMaterial({ color: 0xcfdcec }),
);
scene.add(ground);

// ring markers: the reindeer prance ring and the glass rim, both on-surface
function surfaceRing(radius: number, color: number, opacity: number): THREE.Line {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 128; i++) {
    const a = (i / 128) * Math.PI * 2;
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    pts.push(new THREE.Vector3(x, surfaceY(x, z) + 0.03, z));
  }
  const line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity }),
  );
  line.visible = showRings;
  scene.add(line);
  return line;
}
if (actorName === 'reindeer') {
  surfaceRing(36.5, 0x5f7fae, 0.5); // prance ring
  surfaceRing(40, 0x9fc4ff, 0.65); // glass rim
}

// stage the actor
const actor: Actor & { getState?: () => string } =
  actorName === 'dog'
    ? createDog([], camera)
    : actorName === 'sheep'
      ? createFlock()
      : createReindeer();
scene.add(actor.group);

// handles for headless capture scripts: advance the sim, re-aim, re-render
const lw = window as unknown as Record<string, unknown>;
lw.__labActor = actor;
lw.__labAim = (v: string): void => {
  view = v;
  aimView();
};
lw.__labRender = (): void => {
  renderer.render(scene, camera);
};
lw.__labCamera = camera;

const DT = 1 / 60;
let simT = 0;
function stepTo(target: number): void {
  while (simT < target - 1e-9) {
    const dt = Math.min(DT, target - simT);
    actor.update(dt, simT);
    simT += dt;
  }
}
// advance the sim by whole seconds of fixed steps (state-machine polling)
lw.__labAdvance = (secs: number): void => {
  const n = Math.max(1, Math.ceil(secs / DT));
  for (let i = 0; i < n; i++) {
    actor.update(DT, simT);
    simT += DT;
  }
};

function resize(w: number, h: number): void {
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

const hud = document.getElementById('hud')!;
function showHud(extra: string): void {
  const p = actor.group.position;
  hud.textContent =
    `actor=${actorName}  t=${simT.toFixed(2)}s  view=${view}\n` +
    `pos=(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})  yaw=${actor.group.rotation.y.toFixed(2)}\n` +
    extra;
}

function aimView(): void {
  const p = actor.group.position;
  const yaw = actor.group.rotation.y;
  const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const right = new THREE.Vector3(fwd.z, 0, -fwd.x);
  const target = new THREE.Vector3(p.x, p.y + 1.0, p.z);
  let cam: THREE.Vector3;
  switch (view) {
    case 'front':
      cam = target.clone().addScaledVector(fwd, 5.2).add(new THREE.Vector3(0, 0.7, 0));
      break;
    case 'rear':
      cam = target.clone().addScaledVector(fwd, -5.2).add(new THREE.Vector3(0, 1.2, 0));
      break;
    case 'top':
      cam = target.clone().add(new THREE.Vector3(0, 9, 0.02));
      break;
    case 'iso': {
      const out = new THREE.Vector3(p.x, 0, p.z).normalize();
      cam = target.clone().addScaledVector(out, 4.6).add(new THREE.Vector3(0, 3.4, 0));
      break;
    }
    case 'side':
    default:
      cam = target.clone().addScaledVector(right, 5.2).add(new THREE.Vector3(0, 0.9, 0));
  }
  camera.position.copy(cam);
  camera.lookAt(target);
}

if (stripN > 0) {
  // ---- filmstrip mode: N deterministic frames across `span` seconds ----
  const CELL = 360;
  resize(CELL, CELL);
  const t0 = Math.max(0, warmTo - span);
  stepTo(t0);
  const shots: Array<{ url: string; t: number }> = [];
  for (let i = 0; i < stripN; i++) {
    const frameT = t0 + (span * i) / Math.max(1, stripN - 1);
    stepTo(frameT);
    aimView();
    renderer.render(scene, camera);
    shots.push({ url: renderer.domElement.toDataURL('image/png'), t: frameT });
  }
  // compose the grid
  const cols = Math.min(stripN, 4);
  const rows = Math.ceil(stripN / cols);
  const out = document.createElement('canvas');
  out.width = cols * CELL;
  out.height = rows * (CELL + 22);
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#101a3a';
  ctx.fillRect(0, 0, out.width, out.height);
  let loaded = 0;
  for (let i = 0; i < shots.length; i++) {
    const img = new Image();
    img.onload = () => {
      const cx = (i % cols) * CELL;
      const cy = Math.floor(i / cols) * (CELL + 22);
      ctx.drawImage(img, cx, cy);
      ctx.fillStyle = '#9fb2cc';
      ctx.font = '14px ui-monospace, monospace';
      ctx.fillText(`t=${shots[i]!.t.toFixed(2)}s`, cx + 8, cy + CELL + 16);
      loaded++;
      if (loaded === shots.length) {
        document.body.innerHTML = '';
        document.body.appendChild(out);
        out.style.display = 'block';
      }
    };
    img.src = shots[i]!.url;
  }
  hud.textContent = `filmstrip ${stripN} frames across ${span}s (actor=${actorName})`;
} else if (view === 'free') {
  // ---- interactive orbit ----
  resize(window.innerWidth, window.innerHeight);
  stepTo(warmTo);
  aimView();
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(
    actor.group.position.x,
    actor.group.position.y + 1,
    actor.group.position.z,
  );
  let last = performance.now();
  const loop = (): void => {
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    actor.update(dt, simT);
    simT += dt;
    controls.update();
    renderer.render(scene, camera);
    showHud('orbit: drag to look, wheel to zoom');
    requestAnimationFrame(loop);
  };
  loop();
} else {
  // ---- single deterministic frame ----
  resize(window.innerWidth, window.innerHeight);
  stepTo(warmTo);
  aimView();
  renderer.render(scene, camera);
  showHud('static frame');
}