import * as THREE from 'three';

export interface SnowMessage {
  group: THREE.Group;
  update(): void;
}

const LINES = ['Merry Christmas Clay and Lucy!', 'From Hazel'];
const WRITE_SECONDS = 15;
const CANVAS_W = 1500;
const CANVAS_H = 600;
const PLANE_W = 6.4;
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

  const EM = 96;
  const TRACK = 0.1 * EM;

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

  const widths: number[] = LINES.map((line) => {
    let w = 0;
    for (const ch of line) {
      w += (ch === ' ' ? SPACE_W : GLYPHS[ch]?.w ?? 0.5) * EM + TRACK;
    }
    return w;
  });
  // fit: shrink em if line 1 overflows; centre with the SCALED width
  const fitScale = Math.min(1, (CANVAS_W - 80) / widths[0]!);
  const lineMeta: GlyphLine[] = LINES.map((_, li) => ({
    left: (CANVAS_W - widths[li]! * fitScale) / 2,
    width: widths[li]! * fitScale,
  }));

  LINES.forEach((line, li) => {
    const meta = lineMeta[li]!;
    let x = meta.left;
    for (const ch of line) {
      if (ch === ' ') {
        x += (SPACE_W * EM + TRACK) * fitScale;
        continue;
      }
      const glyph = GLYPHS[ch];
      if (!glyph) {
        x += (0.5 * EM + TRACK) * fitScale;
        continue;
      }
      const jy = (rnd() - 0.5) * 6;
      const rot = (rnd() - 0.5) * 0.06;
      ictx.save();
      ictx.translate(x, LINE_Y[li]! + jy);
      ictx.rotate(rot);
      ictx.scale(fitScale, fitScale);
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
      x += (glyph.w * EM + TRACK) * fitScale;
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