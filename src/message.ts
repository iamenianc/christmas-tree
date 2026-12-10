import * as THREE from 'three';
import { CENSOR_FALLBACK, isCensored } from './censor';
import { surfaceY } from './planet';

export interface SnowMessage {
  group: THREE.Group;
  update(): void;
  /** True while the handwriting reveal is still in progress. */
  isWriting(): boolean;
  /** World position of the current writing edge; false once writing has ended.
   *  Before the first update() lands it falls back to the message anchor. */
  tipWorld(out: THREE.Vector3): boolean;
}

/** Recipient names come from the URL: each path segment is a name and '-' /
 *  '_' / '+' inside a segment split its words; ?to= overrides both. */
export function recipientNames(): string[] {
  let source = window.location.pathname;
  const params = new URLSearchParams(window.location.search);
  const override = params.get('to') ?? params.get('names');
  if (override !== null && override.trim() !== '') source = override;
  else if (import.meta.env.BASE_URL !== '/') {
    // project-page hosts (e.g. github.io/<repo>/) prefix every path
    source = source.replace(import.meta.env.BASE_URL, '/');
  }
  const words: string[] = [];
  for (const seg of source.split('/')) {
    let decoded = seg;
    try {
      decoded = decodeURIComponent(seg);
    } catch {
      /* keep raw segment if it contains stray escapes */
    }
    for (const part of decoded.split(/[-_+]+/)) {
      const w = part.trim();
      // keep the URL's exact casing — no auto-capitalisation
      if (w) words.push(w);
    }
  }
  return words.slice(0, 6);
}

export function joinNames(names: string[]): string {
  if (names.length === 0) return 'everyone';
  if (names.length === 1) return names[0]!;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]!}`;
}

// signature is fixed; only the recipients customise.
// Censored names never reach the snow; if nothing survives, fall back.
export function messageLines(): [string, string] {
  const kept = recipientNames().filter((name) => !isCensored(name));
  const display = kept.length > 0 ? joinNames(kept) : CENSOR_FALLBACK;
  return [`Merry Christmas ${display}!`, 'From Hazel the Dog'];
}

const LINES = messageLines();
const WRITE_SECONDS = 15;
/** Minimum canvas width; grows further if the message needs more room. */
const MIN_CANVAS_W = 1500;
const CANVAS_H = 600;
const CANVAS_PAD = 80;
const PLANE_H = 2.56;
const LINE_Y = [230, 450];
const BANDS: Array<[number, number]> = [
  [0, 330],
  [330, 600],
];

// Single-stroke cursive alphabet, unit box (x 0..~0.7, y 0..1, y down,
// baseline y=1). Vector strokes instead of a font file so the handwriting
// looks hand-made on every device, not just ones with script faces installed.
const GLYPHS: Record<string, { w: number; strokes: number[][][] }> = {
  M: { w: 0.72, strokes: [[[0, 1], [0.12, 0.05], [0.3, 0.8], [0.48, 0.05], [0.6, 1]]] },
  e: {
    // cursive e: enter up the left, loop over the top, cross the middle,
    // round the bottom and exit right — one continuous pen stroke
    w: 0.5,
    strokes: [
      [
        [0.1, 0.9],
        [0.16, 0.55],
        [0.32, 0.42],
        [0.45, 0.52],
        [0.4, 0.7],
        [0.22, 0.78],
        [0.16, 0.88],
        [0.35, 0.93],
        [0.52, 0.86],
      ],
    ],
  },
  r: { w: 0.42, strokes: [[[0.08, 0.95], [0.14, 0.42], [0.26, 0.38], [0.36, 0.46], [0.3, 0.6]]] },
  y: {
    w: 0.56,
    strokes: [
      [[0.06, 0.42], [0.28, 0.95], [0.52, 0.42]],
      [[0.28, 0.95], [0.18, 1.3], [0.4, 1.32]],
    ],
  },
  C: { w: 0.6, strokes: [[[0.55, 0.22], [0.28, 0.08], [0.08, 0.35], [0.06, 0.66], [0.26, 0.95], [0.56, 0.88]]] },
  h: {
    w: 0.56,
    strokes: [
      [[0.1, 0.98], [0.16, 0.05]],
      [[0.16, 0.5], [0.3, 0.38], [0.45, 0.46], [0.48, 0.62], [0.5, 0.98]],
    ],
  },
  i: { w: 0.3, strokes: [[[0.12, 0.95], [0.18, 0.42], [0.24, 0.95]], [[0.2, 0.2], [0.24, 0.15]]] },
  s: { w: 0.48, strokes: [[[0.44, 0.45], [0.24, 0.38], [0.1, 0.5], [0.28, 0.68], [0.4, 0.8], [0.24, 0.95], [0.08, 0.88]]] },
  t: { w: 0.44, strokes: [[[0.2, 0.12], [0.24, 0.85], [0.4, 0.92]], [[0.04, 0.45], [0.42, 0.42]]] },
  m: {
    w: 0.66,
    strokes: [
      [
        [0.08, 0.95],
        [0.12, 0.45],
        [0.14, 0.95],
        [0.16, 0.5],
        [0.3, 0.42],
        [0.34, 0.62],
        [0.36, 0.95],
        [0.38, 0.5],
        [0.52, 0.42],
        [0.56, 0.62],
        [0.58, 0.95],
      ],
    ],
  },
  a: {
    w: 0.56,
    strokes: [
      [[0.45, 0.5], [0.2, 0.42], [0.08, 0.6], [0.2, 0.9], [0.45, 0.85], [0.5, 0.6]],
      [[0.5, 0.45], [0.52, 0.9], [0.62, 0.85]],
    ],
  },
  L: { w: 0.52, strokes: [[[0.12, 0.05], [0.16, 0.9], [0.5, 0.92]]] },
  u: { w: 0.6, strokes: [[[0.08, 0.42], [0.12, 0.85], [0.28, 0.92], [0.34, 0.8], [0.36, 0.42], [0.4, 0.85], [0.56, 0.92], [0.6, 0.8]]] },
  c: { w: 0.48, strokes: [[[0.46, 0.48], [0.24, 0.4], [0.1, 0.6], [0.24, 0.9], [0.48, 0.85]]] },
  o: { w: 0.52, strokes: [[[0.3, 0.4], [0.1, 0.5], [0.08, 0.75], [0.25, 0.93], [0.45, 0.88], [0.52, 0.65], [0.4, 0.42], [0.3, 0.4]]] },
  z: { w: 0.5, strokes: [[[0.1, 0.45], [0.45, 0.42], [0.12, 0.9], [0.5, 0.88]], [[0.5, 0.88], [0.34, 1.25]]] },
  l: { w: 0.36, strokes: [[[0.3, 0.1], [0.18, 0.5], [0.22, 0.9], [0.36, 0.92]]] },
  n: { w: 0.56, strokes: [[[0.1, 0.95], [0.14, 0.45], [0.16, 0.75], [0.3, 0.45], [0.44, 0.55], [0.46, 0.75], [0.48, 0.95]]] },
  d: {
    w: 0.6,
    strokes: [
      [[0.45, 0.5], [0.2, 0.42], [0.08, 0.6], [0.2, 0.9], [0.45, 0.85], [0.5, 0.6]],
      [[0.5, 0.6], [0.55, 0.08], [0.52, 0.5], [0.54, 0.9], [0.64, 0.88]],
    ],
  },
  F: { w: 0.5, strokes: [[[0.12, 0.95], [0.18, 0.05], [0.5, 0.08]], [[0.15, 0.5], [0.42, 0.48]]] },
  H: {
    w: 0.58,
    strokes: [
      [[0.1, 0.05], [0.14, 0.98]],
      [[0.14, 0.5], [0.42, 0.48]],
      [[0.44, 0.05], [0.48, 0.98]],
    ],
  },
  '!': { w: 0.26, strokes: [[[0.18, 0.1], [0.2, 0.7]], [[0.22, 0.94], [0.24, 0.98]]] },
  // --- extended lowercase so arbitrary names can be spelled out ---
  b: { w: 0.56, strokes: [[[0.12, 0.05], [0.16, 0.95]], [[0.14, 0.62], [0.4, 0.42], [0.52, 0.62], [0.4, 0.95], [0.16, 0.9]]] },
  f: { w: 0.42, strokes: [[[0.5, 0.15], [0.3, 0.05], [0.18, 0.2], [0.16, 0.95]], [[0.02, 0.5], [0.4, 0.48]]] },
  g: { w: 0.56, strokes: [[[0.45, 0.5], [0.2, 0.42], [0.08, 0.6], [0.2, 0.9], [0.45, 0.85], [0.5, 0.6]], [[0.5, 0.45], [0.52, 1.08], [0.3, 1.3], [0.14, 1.2]]] },
  j: { w: 0.34, strokes: [[[0.22, 0.42], [0.26, 1.0], [0.12, 1.28], [0.02, 1.22]], [[0.24, 0.2], [0.28, 0.15]]] },
  k: { w: 0.56, strokes: [[[0.12, 0.05], [0.16, 0.95]], [[0.44, 0.45], [0.16, 0.62], [0.42, 0.95]]] },
  p: { w: 0.56, strokes: [[[0.14, 0.42], [0.16, 1.28]], [[0.16, 0.5], [0.4, 0.42], [0.52, 0.6], [0.4, 0.92], [0.16, 0.88]]] },
  q: { w: 0.56, strokes: [[[0.45, 0.5], [0.2, 0.42], [0.08, 0.6], [0.2, 0.9], [0.45, 0.85], [0.5, 0.6]], [[0.5, 0.45], [0.52, 1.28]]] },
  v: { w: 0.56, strokes: [[[0.08, 0.42], [0.28, 0.95], [0.48, 0.42]]] },
  w: { w: 0.66, strokes: [[[0.06, 0.42], [0.2, 0.95], [0.33, 0.5], [0.46, 0.95], [0.6, 0.42]]] },
  x: { w: 0.54, strokes: [[[0.1, 0.45], [0.46, 0.95]], [[0.46, 0.45], [0.1, 0.95]]] },
  // --- extended uppercase ---
  A: { w: 0.6, strokes: [[[0.05, 0.95], [0.3, 0.05], [0.55, 0.95]], [[0.14, 0.6], [0.46, 0.58]]] },
  B: { w: 0.56, strokes: [[[0.12, 0.05], [0.14, 0.95]], [[0.13, 0.08], [0.42, 0.12], [0.4, 0.45], [0.14, 0.48]], [[0.14, 0.48], [0.46, 0.52], [0.44, 0.9], [0.13, 0.92]]] },
  D: { w: 0.58, strokes: [[[0.12, 0.05], [0.14, 0.95]], [[0.13, 0.07], [0.42, 0.18], [0.48, 0.5], [0.4, 0.85], [0.14, 0.93]]] },
  E: { w: 0.5, strokes: [[[0.45, 0.08], [0.14, 0.06], [0.15, 0.95], [0.46, 0.92]], [[0.15, 0.5], [0.38, 0.48]]] },
  G: { w: 0.6, strokes: [[[0.55, 0.22], [0.28, 0.08], [0.08, 0.35], [0.06, 0.66], [0.26, 0.95], [0.52, 0.9]], [[0.52, 0.9], [0.54, 0.6], [0.36, 0.58]]] },
  I: { w: 0.3, strokes: [[[0.2, 0.05], [0.22, 0.95]]] },
  J: { w: 0.5, strokes: [[[0.4, 0.05], [0.42, 0.7], [0.28, 0.95], [0.12, 0.88]]] },
  K: { w: 0.58, strokes: [[[0.12, 0.05], [0.14, 0.95]], [[0.48, 0.05], [0.15, 0.52]], [[0.2, 0.48], [0.5, 0.95]]] },
  N: { w: 0.6, strokes: [[[0.1, 0.95], [0.12, 0.05], [0.48, 0.95], [0.5, 0.05]]] },
  O: { w: 0.6, strokes: [[[0.3, 0.05], [0.08, 0.3], [0.06, 0.7], [0.3, 0.95], [0.5, 0.7], [0.52, 0.3], [0.3, 0.05]]] },
  P: { w: 0.54, strokes: [[[0.12, 0.05], [0.14, 0.95]], [[0.13, 0.07], [0.44, 0.12], [0.44, 0.45], [0.14, 0.5]]] },
  Q: { w: 0.6, strokes: [[[0.3, 0.05], [0.08, 0.3], [0.06, 0.7], [0.3, 0.95], [0.5, 0.7], [0.52, 0.3], [0.3, 0.05]], [[0.36, 0.78], [0.56, 1.02]]] },
  R: { w: 0.56, strokes: [[[0.12, 0.05], [0.14, 0.95]], [[0.13, 0.07], [0.44, 0.12], [0.44, 0.45], [0.14, 0.5]], [[0.2, 0.5], [0.5, 0.95]]] },
  S: { w: 0.52, strokes: [[[0.48, 0.15], [0.24, 0.05], [0.08, 0.2], [0.2, 0.45], [0.4, 0.55], [0.48, 0.75], [0.3, 0.95], [0.08, 0.88]]] },
  T: { w: 0.56, strokes: [[[0.06, 0.08], [0.54, 0.06]], [[0.3, 0.07], [0.32, 0.95]]] },
  U: { w: 0.6, strokes: [[[0.1, 0.05], [0.12, 0.7], [0.3, 0.95], [0.48, 0.7], [0.5, 0.05]]] },
  V: { w: 0.58, strokes: [[[0.08, 0.05], [0.3, 0.95], [0.52, 0.05]]] },
  W: { w: 0.68, strokes: [[[0.04, 0.05], [0.18, 0.95], [0.32, 0.3], [0.46, 0.95], [0.6, 0.05]]] },
  X: { w: 0.56, strokes: [[[0.08, 0.05], [0.5, 0.95]], [[0.5, 0.05], [0.08, 0.95]]] },
  Y: { w: 0.56, strokes: [[[0.08, 0.05], [0.3, 0.5], [0.52, 0.05]], [[0.3, 0.5], [0.32, 0.95]]] },
  Z: { w: 0.54, strokes: [[[0.1, 0.08], [0.5, 0.06], [0.12, 0.9], [0.52, 0.88]]] },
  // --- light punctuation names may carry ---
  "'": { w: 0.2, strokes: [[[0.2, 0.2], [0.16, 0.34]]] },
  ',': { w: 0.22, strokes: [[[0.2, 0.78], [0.14, 0.95]]] },
  '.': { w: 0.22, strokes: [[[0.18, 0.92], [0.2, 0.96]]] },
};
const SPACE_W = 0.3;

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

interface GlyphLine {
  left: number;
  width: number;
}

export function createSnowMessage(
  anchor: THREE.Vector3,
  camera: THREE.Camera,
): SnowMessage {
  const group = new THREE.Group();

  const EM = 96;
  const TRACK = 0.1 * EM;

  // ---- size the sheet to the message: the widest line decides the canvas,
  // so long names never force a downscale; short ones keep a compact sheet
  const lineWidths = LINES.map((line) => {
    let w = 0;
    for (const ch of line) {
      w += (ch === ' ' ? SPACE_W : GLYPHS[ch]?.w ?? 0.5) * EM + TRACK;
    }
    return w;
  });
  const maxWidth = Math.max(...lineWidths);
  const CANVAS_W = Math.max(
    MIN_CANVAS_W,
    Math.ceil((maxWidth + CANVAS_PAD) / 4) * 4,
  );
  // keep the snow decal's world proportions matched to the canvas
  const PLANE_W = (PLANE_H * CANVAS_W) / CANVAS_H;

  // ---- ink layer: stroke-drawn cursive with hand wobble ----
  const ink = document.createElement('canvas');
  ink.width = CANVAS_W;
  ink.height = CANVAS_H;
  const ictx = ink.getContext('2d')!;

  // deterministic PRNG so the handwriting is identical every load
  let seed = 7;
  const rnd = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  const drawStroke = (pts: number[][], oy: number, color: string): void => {
    ictx.strokeStyle = color;
    ictx.beginPath();
    ictx.moveTo(pts[0]![0]! * EM, oy + pts[0]![1]! * EM);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i]![0]! + pts[i + 1]![0]!) / 2;
      const my = (pts[i]![1]! + pts[i + 1]![1]!) / 2;
      ictx.quadraticCurveTo(
        pts[i]![0]! * EM,
        oy + pts[i]![1]! * EM,
        mx * EM,
        oy + my * EM,
      );
    }
    const last = pts[pts.length - 1]!;
    ictx.lineTo(last[0]! * EM, oy + last[1]! * EM);
    ictx.stroke();
  };

  const lineMeta: GlyphLine[] = LINES.map((_, li) => ({
    left: (CANVAS_W - lineWidths[li]!) / 2,
    width: lineWidths[li]!,
  }));

  LINES.forEach((line, li) => {
    const meta = lineMeta[li]!;
    let x = meta.left;
    for (const ch of line) {
      if (ch === ' ') {
        x += SPACE_W * EM + TRACK;
        continue;
      }
      const glyph = GLYPHS[ch];
      if (!glyph) {
        x += 0.5 * EM + TRACK;
        continue;
      }
      const jy = (rnd() - 0.5) * 6;
      const rot = (rnd() - 0.5) * 0.06;
      ictx.save();
      ictx.translate(x, LINE_Y[li]! + jy);
      ictx.rotate(rot);
      ictx.translate(0, -EM);
      ictx.lineWidth = EM * 0.115;
      ictx.lineCap = 'round';
      ictx.lineJoin = 'round';
      // emboss: light rim above, dark body
      for (const st of glyph.strokes) {
        drawStroke(st, -3, 'rgba(235,243,255,0.5)');
      }
      for (const st of glyph.strokes) {
        drawStroke(st, 0, 'rgba(64,84,124,0.95)');
      }
      ictx.restore();
      x += glyph.w * EM + TRACK;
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
  // bend the sheet onto the planet's curvature so every edge stays in the snow
  const planeGeo = new THREE.PlaneGeometry(PLANE_W, PLANE_H, 28, 10);
  {
    const pos = planeGeo.attributes.position as THREE.BufferAttribute;
    const cosP = Math.cos(decal.rotation.y);
    const sinP = Math.sin(decal.rotation.y);
    const anchorDrop = surfaceY(anchor.x, anchor.z);
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      // after rotation.x = -PI/2 the local (x, y) lies flat as world (x, -y)
      const ox = px * cosP - py * sinP;
      const oz = -px * sinP - py * cosP;
      const drop = surfaceY(anchor.x + ox, anchor.z + oz) - anchorDrop;
      pos.setZ(i, drop);
    }
    planeGeo.computeVertexNormals();
  }
  const plane = new THREE.Mesh(
    planeGeo,
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    }),
  );
  plane.rotation.x = -Math.PI / 2;
  plane.renderOrder = 2;
  decal.add(plane);
  decal.position.set(
    anchor.x,
    surfaceY(anchor.x, anchor.z) + 0.02,
    anchor.z,
  );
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
  // writing-edge observability for other actors (the dog watches this)
  let writing = true;
  let tipValid = false;
  const lastTip = new THREE.Vector3();

  const update = (): void => {
    const p = Math.min(1, (performance.now() - start) / 1000 / WRITE_SECONDS);
    writing = p < 1;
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
      lastTip.copy(tip);
      tipValid = true;
    } else {
      sparkle.visible = false;
    }
  };

  return {
    group,
    update,
    isWriting: () => writing,
    tipWorld: (out: THREE.Vector3): boolean => {
      if (!writing) return false;
      if (tipValid) out.copy(lastTip);
      else out.copy(anchor);
      return true;
    },
  };
}