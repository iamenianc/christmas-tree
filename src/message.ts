import * as THREE from 'three';

export interface SnowMessage {
  group: THREE.Group;
  update(): void;
}

const LINES = ['Merry Christmas Clay and Lucy!', 'From Hazel'];
const WRITE_SECONDS = 15;
// canvas aspect matches the plane (2.5:1); wide enough that line 1 never clips
const CANVAS_W = 1800;
const CANVAS_H = 720;
const PLANE_W = 5.2;
const PLANE_H = 2.08;
const LINE_Y = [270, 505];

interface Glyph {
  ch: string;
  x: number;
  y: number;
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

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d')!;
  ctx.font = 'italic 700 92px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // lay out every glyph once so the writing order and sparkle tip are known
  const glyphs: Glyph[] = [];
  LINES.forEach((line, li) => {
    const width = ctx.measureText(line).width;
    let x = CANVAS_W / 2 - width / 2;
    for (const ch of line) {
      const adv = ctx.measureText(ch).width;
      glyphs.push({ ch, x: x + adv / 2, y: LINE_Y[li]! });
      x += adv;
    }
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;


  // decal parent spins around world Y so the text reads straight from the
  // default camera; the plane itself lies flat on the snow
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
  sparkle.scale.setScalar(0.3);
  sparkle.visible = false;
  group.add(sparkle);
  decal.updateMatrixWorld(true);

  const drawGlyph = (g: Glyph): void => {
    // deep shadow first, offset down: reads as pressed into the snow
    ctx.fillStyle = 'rgba(58,74,110,0.9)';
    ctx.fillText(g.ch, g.x, g.y + 6);
    ctx.fillStyle = 'rgba(126,146,188,0.95)';
    ctx.fillText(g.ch, g.x, g.y);
  };

  const per = WRITE_SECONDS / glyphs.length;
  let revealed = 0;
  const tip = new THREE.Vector3();
  // absolute wall clock from creation: the writing lands on schedule even if
  // frames are seconds apart (capped frame deltas would stretch it)
  const start = performance.now();

  const update = (): void => {
    const due = Math.min(
      glyphs.length,
      Math.floor((performance.now() - start) / 1000 / per),
    );
    if (due > revealed) {
      while (revealed < due) {
        drawGlyph(glyphs[revealed]!);
        revealed++;
      }
      texture.needsUpdate = true;
    }
    if (revealed < glyphs.length) {
      const g = glyphs[Math.max(0, revealed - 1)]!;
      tip.set(
        (g.x / CANVAS_W - 0.5) * PLANE_W,
        (0.5 - g.y / CANVAS_H) * PLANE_H,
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