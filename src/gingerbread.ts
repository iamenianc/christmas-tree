import * as THREE from 'three';
import { surfaceY } from './planet';
import { mulberry32 } from './tree';
import {
  brickTexture,
  cookieTexture,
  roofTexture,
  smokeTexture,
  windowTexture,
} from './textures';

export interface GingerbreadHouse {
  group: THREE.Group;
  update(dt: number, elapsed: number): void;
}

/** A gingerbread cottage: cookie walls, icing scallops, candy-cane posts,
 *  chocolate door, warm windows with light pooling on the snow, and a
 *  chimney puffing slow smoke. Fully procedural, Lambert-bodied like the
 *  rest of the scene; only the window glass and glows use unlit materials. */

const W = 3.4; // wall width (x)
const D = 2.5; // wall depth (z)
const WALL_H = 1.9; // eave height
const RISE = 1.15; // ridge above eaves
const SINK = 0.2; // how deep the walls sit into the snow

const CHOCOLATE = 0x4a2c17;
const ICING = 0xeef4fa;

const CANDY_PALETTE = [0xd93025, 0x2e9e4f, 0xf2b32c, 0xe86ea4, 0xf07f2e];

function softDiscTexture(inner: string, outer: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, inner);
  g.addColorStop(0.55, outer);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function caneTexture(): THREE.CanvasTexture {
  // white stick with diagonal red stripes; the shear makes the bands wrap
  // helically around the cylinder instead of stacking as rings
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f7f5ef';
  ctx.fillRect(0, 0, 32, 64);
  ctx.fillStyle = '#d93025';
  ctx.setTransform(1, 0, 0.55, 1, 0, 0);
  for (let y = -32; y < 96; y += 24) ctx.fillRect(-32, y, 96, 10);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface Puff {
  sprite: THREE.Sprite;
  age: number;
  life: number;
  drift: number;
  sway: number;
}

export function createGingerbreadHouse(
  anchor: THREE.Vector3,
  camera: THREE.Camera,
): GingerbreadHouse {
  const group = new THREE.Group();
  const rnd = mulberry32(20261224);

  // face the default reader: front (+z local) turns toward the camera
  const dx = camera.position.x - anchor.x;
  const dz = camera.position.z - anchor.z;
  group.rotation.y = Math.atan2(dx, dz);
  group.position.set(
    anchor.x,
    surfaceY(anchor.x, anchor.z) - 0.02,
    anchor.z,
  );

  const cookieTex = cookieTexture();
  cookieTex.repeat.set(2, 1);
  const roofTex = roofTexture();
  roofTex.repeat.set(2, 1);
  const brickTex = brickTexture();
  brickTex.repeat.set(1, 2);
  const cookieMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    map: cookieTex,
    bumpMap: cookieTex,
    bumpScale: 0.035,
  });
  const darkMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    map: roofTex,
    bumpMap: roofTex,
    bumpScale: 0.05,
  });
  const icingMat = new THREE.MeshLambertMaterial({ color: ICING });
  const chocMat = new THREE.MeshLambertMaterial({ color: CHOCOLATE });
  const glassMat = new THREE.MeshBasicMaterial({ map: windowTexture() });
  const caneMat = new THREE.MeshLambertMaterial({ map: caneTexture() });

  const y0 = -SINK; // wall bottoms buried in the snow

  // ---- contact shadow so the house sits in the snow, not on it ----
  const shade = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 1.8, D * 2.0),
    new THREE.MeshBasicMaterial({
      map: softDiscTexture('rgba(30,40,70,0.30)', 'rgba(30,40,70,0.10)'),
      depthWrite: false,
      transparent: true,
      toneMapped: false,
    }),
  );
  shade.rotation.x = -Math.PI / 2;
  shade.position.y = 0.02;
  shade.renderOrder = 1;
  group.add(shade);

  // ---- walls + gables ----
  const walls = new THREE.Mesh(new THREE.BoxGeometry(W, WALL_H, D), cookieMat);
  walls.position.y = y0 + WALL_H / 2;
  group.add(walls);

  // low stone foundation anchors the cottage to the snow
  const foundation = new THREE.Mesh(
    new THREE.BoxGeometry(W + 0.16, 0.22, D + 0.16),
    new THREE.MeshLambertMaterial({ color: 0x838894 }),
  );
  foundation.position.y = -0.08;
  group.add(foundation);
  const stoneMat = new THREE.MeshLambertMaterial({ color: 0x9aa0aa });
  for (let i = 0; i < 9; i++) {
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.13, 0), stoneMat);
    const a = (i / 9) * Math.PI * 2;
    stone.position.set(
      Math.cos(a) * (W / 2 + 0.05),
      -0.02,
      Math.sin(a) * (D / 2 + 0.05),
    );
    stone.scale.set(1.2, 0.55, 0.8);
    stone.rotation.y = a;
    group.add(stone);
  }

  const gableShape = new THREE.Shape();
  gableShape.moveTo(-W / 2, 0);
  gableShape.lineTo(W / 2, 0);
  gableShape.lineTo(0, RISE);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, {
    depth: 0.14,
    bevelEnabled: false,
  });
  for (const zs of [1, -1]) {
    const gable = new THREE.Mesh(gableGeo, cookieMat);
    gable.position.set(0, y0 + WALL_H, zs * (D / 2 - 0.07));
    if (zs < 0) gable.rotation.y = Math.PI;
    group.add(gable);
  }

  // ---- roof slabs ----
  // each slab spans eave-overhang point -> apex; anchoring both ends keeps
  // the overhang on the eaves and stops any beam poking past the ridge
  for (const s of [1, -1]) {
    const ex = s * (W / 2 + 0.3); // eave edge incl. overhang
    const ey = y0 + WALL_H + 0.02;
    const ax = 0; // apex
    const ay = y0 + WALL_H + RISE + 0.05;
    const dx = ax - ex;
    const dy = ay - ey;
    const len = Math.hypot(dx, dy);
    const ux = dx / len;
    const uy = dy / len;
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(len, 0.11, D + 0.62),
      darkMat,
    );
    slab.position.set(ex + (ux * len) / 2, ey + (uy * len) / 2, 0);
    slab.rotation.z = Math.atan2(uy, ux);
    group.add(slab);
  }
  const ridgeCap = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.14, D + 0.62),
    darkMat,
  );
  ridgeCap.position.set(0, y0 + WALL_H + RISE + 0.06, 0);
  group.add(ridgeCap);

  // ---- icing: scallop beads along eaves, rakes and ridge ----
  const beadGeo = new THREE.SphereGeometry(0.085, 8, 6);
  const beadAt = (x: number, y: number, z: number): void => {
    const b = new THREE.Mesh(beadGeo, icingMat);
    b.position.set(x, y, z);
    b.scale.set(1, 0.62, 1);
    group.add(b);
  };
  const eaveY = y0 + WALL_H + 0.02;
  for (const s of [1, -1]) {
    for (let z = -D / 2 - 0.31; z <= D / 2 + 0.32; z += 0.31) {
      beadAt(s * (W / 2 + 0.3), eaveY, z); // eave edges
    }
    for (let t = 0.12; t < 1; t += 0.16) {
      // gable rake edges, front and back
      const bx = s * (W / 2) * (1 - t);
      const by = y0 + WALL_H + RISE * t + 0.06;
      beadAt(bx, by, D / 2 + 0.16);
      beadAt(bx, by, -D / 2 - 0.16);
    }
  }
  for (let z = -D / 2 - 0.3; z <= D / 2 + 0.31; z += 0.3) {
    beadAt(0, y0 + WALL_H + RISE + 0.16, z); // icing ridge over the cap
  }
  // icicles hanging from the eave scallops
  const icicleGeo = new THREE.ConeGeometry(1, 1, 6);
  for (const s of [1, -1]) {
    for (let z = -D / 2 - 0.2; z <= D / 2 + 0.21; z += 0.34) {
      const len = 0.12 + rnd() * 0.22;
      const r = 0.025 + rnd() * 0.018;
      const ic = new THREE.Mesh(icicleGeo, icingMat);
      ic.scale.set(r, len, r);
      ic.rotation.z = Math.PI;
      ic.position.set(s * (W / 2 + 0.3), eaveY - len / 2 - 0.03, z);
      group.add(ic);
    }
  }

  // ---- candy: gumdrops ringing the base ----
  const dropGeo = new THREE.SphereGeometry(0.12, 10, 8);
  const perim: Array<[number, number]> = [];
  for (let x = -W / 2 + 0.2; x <= W / 2 - 0.19; x += 0.42) {
    perim.push([x, D / 2 + 0.16], [x, -D / 2 - 0.16]);
  }
  for (let z = -D / 2 + 0.4; z <= D / 2 - 0.39; z += 0.42) {
    perim.push([W / 2 + 0.16, z], [-W / 2 - 0.16, z]);
  }
  perim.forEach(([px, pz], i) => {
    const mat = new THREE.MeshLambertMaterial({
      color: CANDY_PALETTE[i % CANDY_PALETTE.length],
    });
    const drop = new THREE.Mesh(dropGeo, mat);
    drop.position.set(px, 0.06, pz);
    drop.scale.set(1, 0.78, 1);
    drop.rotation.y = rnd() * Math.PI;
    group.add(drop);
  });

  // candy-cane posts flanking the front
  const caneGeo = new THREE.CylinderGeometry(0.07, 0.07, 1.5, 10);
  const hookGeo = new THREE.TorusGeometry(0.15, 0.07, 8, 14, Math.PI);
  for (const s of [1, -1]) {
    const cane = new THREE.Mesh(caneGeo, caneMat);
    cane.position.set(s * (W / 2 - 0.28), 0.72, D / 2 + 0.3);
    group.add(cane);
    const hook = new THREE.Mesh(hookGeo, caneMat);
    hook.position.set(s * (W / 2 - 0.28) - s * 0.15, 1.47, D / 2 + 0.3);
    group.add(hook);
  }

  // sprinkle candies on the roof slopes
  for (let i = 0; i < 10; i++) {
    const s = i % 2 === 0 ? 1 : -1;
    const t = 0.25 + rnd() * 0.6;
    const px = s * (W / 2) * (1 - t) * 0.9;
    const py = y0 + WALL_H + RISE * t + 0.1;
    const pz = (rnd() - 0.5) * (D + 0.3);
    const candy = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 8, 6),
      new THREE.MeshLambertMaterial({
        color: CANDY_PALETTE[(i + 2) % CANDY_PALETTE.length],
      }),
    );
    candy.position.set(px, py, pz);
    candy.scale.set(1, 0.7, 1);
    group.add(candy);
  }

  // ---- chocolate door with icing trim and a gumdrop knob ----
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.72, 1.15, 0.1),
    chocMat,
  );
  door.position.set(0, y0 + 0.62, D / 2 + 0.03);
  group.add(door);
  // half-disc dome over the door: bake the orientation into the geometry
  // (axis along z, curve pointing up) — euler orders kept tripping on this
  const doorTopGeo = new THREE.CylinderGeometry(
    0.36,
    0.36,
    0.1,
    16,
    1,
    false,
    0,
    Math.PI,
  );
  doorTopGeo.rotateX(Math.PI / 2);
  doorTopGeo.rotateZ(Math.PI / 2);
  const doorTop = new THREE.Mesh(doorTopGeo, chocMat);
  doorTop.position.set(0, y0 + 1.19, D / 2 + 0.03);
  group.add(doorTop);
  const knob = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 8, 6),
    new THREE.MeshLambertMaterial({ color: 0xd93025 }),
  );
  knob.position.set(0.2, y0 + 0.68, D / 2 + 0.1);
  group.add(knob);
  for (let i = 0; i <= 6; i++) {
    const a = (Math.PI * i) / 6;
    beadAt(Math.cos(a) * 0.42, y0 + 1.19 + Math.sin(a) * 0.42, D / 2 + 0.09);
    if (i === 0 || i === 6) {
      const side = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 1.2, 0.09),
        icingMat,
      );
      side.position.set(Math.cos(a) * 0.42, y0 + 0.6, D / 2 + 0.08);
      group.add(side);
    }
  }

  // wreath on the chocolate door
  const wreath = new THREE.Mesh(
    new THREE.TorusGeometry(0.16, 0.045, 8, 24),
    new THREE.MeshLambertMaterial({ color: 0x2f6b3a }),
  );
  wreath.position.set(0, y0 + 0.86, D / 2 + 0.12);
  group.add(wreath);
  const berryMat = new THREE.MeshLambertMaterial({ color: 0xd93025 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const berry = new THREE.Mesh(new THREE.SphereGeometry(0.025, 7, 6), berryMat);
    berry.position.set(
      Math.cos(a) * 0.16,
      y0 + 0.86 + Math.sin(a) * 0.16,
      D / 2 + 0.17,
    );
    group.add(berry);
  }
  const bow = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 8, 6),
    new THREE.MeshLambertMaterial({ color: 0xd93025 }),
  );
  bow.scale.set(1.5, 0.7, 0.6);
  bow.position.set(0, y0 + 0.68, D / 2 + 0.16);
  group.add(bow);

  // ---- windows: lit glass, icing frame, cross panes ----
  const glowSprites: THREE.Sprite[] = [];
  const glowTex = softDiscTexture(
    'rgba(255,190,110,0.85)',
    'rgba(255,150,70,0.28)',
  );
  const windowAt = (
    x: number,
    y: number,
    z: number,
    yaw: number,
    size: number,
  ): void => {
    const win = new THREE.Group();
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(size + 0.14, size + 0.14, 0.07),
      icingMat,
    );
    win.add(frame);
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      glassMat,
    );
    glass.position.z = 0.045;
    win.add(glass);
    const barV = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, size, 0.03),
      icingMat,
    );
    barV.position.z = 0.06;
    win.add(barV);
    const barH = new THREE.Mesh(
      new THREE.BoxGeometry(size, 0.045, 0.03),
      icingMat,
    );
    barH.position.z = 0.06;
    win.add(barH);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        opacity: 0.42,
      }),
    );
    glow.scale.setScalar(size * 1.8);
    glow.position.z = 0.12;
    win.add(glow);
    glowSprites.push(glow);
    win.position.set(x, y, z);
    win.rotation.y = yaw;
    group.add(win);
  };
  const wy = y0 + WALL_H * 0.62;
  windowAt(-0.98, wy, D / 2 + 0.05, 0, 0.5);
  windowAt(0.98, wy, D / 2 + 0.05, 0, 0.5);
  windowAt(W / 2 + 0.05, wy, 0, Math.PI / 2, 0.5);
  windowAt(-W / 2 - 0.05, wy, 0, -Math.PI / 2, 0.5);
  windowAt(0, y0 + WALL_H + RISE * 0.42, D / 2 + 0.1, 0, 0.36);

  // ---- warm interior light spilling onto the snow ----
  const hearth = new THREE.PointLight(0xff9a3c, 1.5, 7.5, 2);
  hearth.position.set(0, y0 + 1.15, 0);
  group.add(hearth);

  // window pools: two soft spotlights wash the snow in front of the cottage
  for (const sx of [-0.98, 0.98]) {
    const spot = new THREE.SpotLight(0xffb05a, 6, 7, Math.PI / 4.2, 0.8, 2);
    spot.position.set(sx, wy, D / 2 + 0.12);
    const target = new THREE.Object3D();
    target.position.set(sx * 1.7, 0, D / 2 + 2.3);
    group.add(target);
    spot.target = target;
    group.add(spot);
  }
  // little lantern over the door
  const lantern = new THREE.Mesh(
    new THREE.BoxGeometry(0.13, 0.2, 0.13),
    new THREE.MeshBasicMaterial({ color: 0xffc06a }),
  );
  lantern.position.set(0, y0 + 1.5, D / 2 + 0.2);
  group.add(lantern);
  const lanternCap = new THREE.Mesh(
    new THREE.ConeGeometry(0.12, 0.09, 4),
    chocMat,
  );
  lanternCap.position.set(0, y0 + 1.64, D / 2 + 0.2);
  lanternCap.rotation.y = Math.PI / 4;
  group.add(lanternCap);
  const lanternLight = new THREE.PointLight(0xffa64d, 0.9, 4, 2);
  lanternLight.position.set(0, y0 + 1.46, D / 2 + 0.28);
  group.add(lanternLight);

  // ---- chimney on the back slope ----
  const chX = -0.75;
  const chBaseY =
    y0 + WALL_H + RISE * (1 - Math.abs(chX) / (W / 2)) - 0.15;
  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.95, 0.46),
    new THREE.MeshLambertMaterial({ color: 0xd8b09a, map: brickTex }),
  );
  chimney.position.set(chX, chBaseY + 0.42, -0.55);
  group.add(chimney);
  const chimCap = new THREE.Mesh(
    new THREE.BoxGeometry(0.6, 0.12, 0.6),
    icingMat,
  );
  chimCap.position.set(chX, chBaseY + 0.92, -0.55);
  group.add(chimCap);
  const chimBand = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.1, 0.5),
    new THREE.MeshLambertMaterial({ color: 0xd93025 }),
  );
  chimBand.position.set(chX, chBaseY + 0.62, -0.55);
  group.add(chimBand);
  const chimneyTop = new THREE.Vector3(chX, chBaseY + 1.0, -0.55);

  // ---- smoke puffs ----
  const smokeTex = smokeTexture();
  const puffs: Puff[] = [];
  const PUFF_COUNT = 22;
  const PUFF_LIFE = 3.4;
  for (let i = 0; i < PUFF_COUNT; i++) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: smokeTex,
        depthWrite: false,
        transparent: true,
        opacity: 0,
      }),
    );
    group.add(sprite);
    puffs.push({
      sprite,
      // pre-age so the plume is already flowing on the first frame
      age: (i / PUFF_COUNT) * PUFF_LIFE,
      life: PUFF_LIFE,
      drift: 0.12 + rnd() * 0.1,
      sway: rnd() * Math.PI * 2,
    });
  }

  const update = (dt: number, elapsed: number): void => {
    // candle-like flicker on the window glow and hearth light
    const flick =
      1 + 0.05 * Math.sin(elapsed * 7.3) + 0.035 * Math.sin(elapsed * 13.7 + 1.3);
    hearth.intensity = 1.5 * flick;
    for (let i = 0; i < glowSprites.length; i++) {
      const m = glowSprites[i]!.material as THREE.SpriteMaterial;
      m.opacity = 0.42 * (1 + 0.1 * Math.sin(elapsed * 6.1 + i * 1.7));
    }
    for (const p of puffs) {
      p.age += dt;
      if (p.age > p.life) {
        p.age -= p.life;
        p.sway = rnd() * Math.PI * 2;
      }
      const t = p.age / p.life; // 0..1
      const m = p.sprite.material as THREE.SpriteMaterial;
      p.sprite.position.set(
        chimneyTop.x + p.drift * p.age + Math.sin(p.sway + t * 4) * 0.1,
        chimneyTop.y + t * 1.6,
        chimneyTop.z + Math.cos(p.sway * 1.3 + t * 3) * 0.07 - t * 0.14,
      );
      p.sprite.scale.setScalar(0.3 + t * 1.35);
      m.opacity = 0.24 * Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 1.1;
    }
  };

  return { group, update };
}