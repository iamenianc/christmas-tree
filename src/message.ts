import * as THREE from 'three';

export interface SnowMessage {
  group: THREE.Group;
  update(): void;
}

const LINES = ['Merry Christmas Clay and Lucy!', 'From Hazel'];
const WRITE_SECONDS = 15;
// canvas aspect matches the plane (2.5:1); wide enough that line 1 never clips
const CANVAS_W = 1500;
const CANVAS_H = 600;
const PLANE_W = 6.4;
const PLANE_H = 2.56;
const LINE_Y = [210, 430];
const BANDS: Array<[number, number]> = [
  [0, 310],
  [310, 600],
];
// script faces first; whatever the device falls back to, the per-glyph wobble
// below keeps the writing hand-made
const FONT_STACK =
  '"Segoe Script", "Bradley Hand", "Brush Script MT", "Comic Sans MS", cursive';

interface GlyphLine {
  left: number;
  width: number;
  center: number;
}

function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,244,200,0.95)');
  g.addColorStop(0.4, 'rgba(255,224,150,0.4)');
  g.addColorStop(1, 'rgba(255,210,120,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSnowMessage(
  anchor: THREE.Vector3,
  camera: THREE.Camera,
): SnowMessage {
  const group = new THREE.Group();

  // ---- ink layer: every glyph drawn once, with hand wobble ----
  const ink = document.createElement('canvas');
  ink.width = CANVAS_W;
  ink.height = CANVAS_H;
  const ictx = ink.getContext('2d')!;
  const setFont = (px: number): void => {
    ictx.font = `italic 700 ${px}px ${FONT_STACK}`;
  };
  let fontPx = 104;
  setFont(fontPx);
  const fit = ictx.measureText(LINES[0]!).width;
  if (fit > CANVAS_W - 80) {
    fontPx = Math.floor((fontPx * (CANVAS_W - 80)) / fit);
    setFont(fontPx);
  }
  ictx.textAlign = 'center';
  ictx.textBaseline = 'middle';

  // deterministic PRNG so the "handwriting" is identical every load
  let seed = 7;
  const rnd = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  const lineMeta: GlyphLine[] = [];
  LINES.forEach((line, li) => {
    const lw = ictx.measureText(line).width;
    const left = (CANVAS_W - lw) / 2;
    lineMeta.push({ left, width: lw, center: LINE_Y[li]! });
    let x = left;
    for (const ch of line) {
      const adv = ictx.measureText(ch).width;
      ictx.save();
      ictx.translate(x + adv / 2, LINE_Y[li]! + (rnd() - 0.5) * 16);
      ictx.rotate((rnd() - 0.5) * 0.24);
      ictx.fillStyle = 'rgba(58,74,110,0.9)';
      ictx.fillText(ch, 0, 7);
      ictx.fillStyle = 'rgba(126,146,188,0.95)';
      ictx.fillText(ch, 0, 0);
      ictx.restore();
      x += adv;
    }
  });

  // ---- visible layer: progressive reveal with a feathered writing edge ----
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  const decal = new THREE.Group();
  const d = new THREE.Vector3().subVectors(camera.position, anchor);
  d.y = 0;
  // text top points away from the reader so it reads left-to-right from camera
  decal.rotation.y = Math.atan2(d.x, d.z);
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(PLANE_W, PLANE_H),
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    }),
  );
  plane.rotation.x = -Math.PI / 2;
  plane.renderOrder = 2;
  decal.add(plane);
  decal.position.copy(anchor);
  decal.position.y = 0.02;
  group.add(decal);

  const sparkle = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture(),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    }),
  );
  sparkle.scale.setScalar(0.4);
  sparkle.visible = false;
  group.add(sparkle);
  decal.updateMatrixWorld(true);

  const start = performance.now();
  let lastUpload = 0;
  const tip = new THREE.Vector3();

  const update = (): void => {
    const p = Math.min(1, (performance.now() - start) / 1000 / WRITE_SECONDS);
    const frac1 = Math.min(1, p * 2);
    const frac2 = Math.max(0, p * 2 - 1);

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    const blit = (li: number, frac: number): void => {
      if (frac <= 0) return;
      const meta = lineMeta[li]!;
      const band = BANDS[li]!;
      const w = Math.max(1, meta.width * frac);
      ctx.drawImage(
        ink,
        meta.left,
        band[0],
        w,
        band[1] - band[0],
        meta.left,
        band[0],
        w,
        band[1] - band[0],
      );
      if (frac < 1) {
        // feather the growing edge so the line advances like a pen stroke
        const edge = meta.left + w;
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        const g = ctx.createLinearGradient(edge - 40, 0, edge + 2, 0);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(0,0,0,1)');
        ctx.fillStyle = g;
        ctx.fillRect(edge - 40, band[0], 42, band[1] - band[0]);
        ctx.restore();
      }
    };
    blit(0, frac1);
    blit(1, frac2);

    const now = performance.now();
    if (p < 1) {
      if (now - lastUpload > 50) {
        texture.needsUpdate = true;
        lastUpload = now;
      }
    } else if (lastUpload !== -1) {
      texture.needsUpdate = true;
      lastUpload = -1;
    }

    // sparkle rides the writing edge
    if (p < 1) {
      const li = frac2 > 0 ? 1 : 0;
      const meta = lineMeta[li]!;
      const frac = li === 0 ? frac1 : frac2;
      const gx = meta.left + meta.width * frac;
      tip.set(
        (gx / CANVAS_W - 0.5) * PLANE_W,
        (0.5 - LINE_Y[li]! / CANVAS_H) * PLANE_H,
        0.02,
      );
      plane.localToWorld(tip);
      sparkle.position.copy(tip);
      sparkle.visible = true;
    } else {
      sparkle.visible = false;
    }
  };

  return { group, update };
}