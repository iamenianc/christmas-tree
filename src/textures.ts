import * as THREE from 'three';

/** Deterministic local PRNG (kept independent of the tree module). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hex(n: number): string {
  return `#${n.toString(16).padStart(6, '0')}`;
}

interface TexOptions {
  srgb?: boolean;
  repeat?: boolean;
}

export function makeTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  opts: TexOptions = {},
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  if (opts.srgb !== false) tex.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = 4;
  return tex;
}

function radial(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  stops: Array<[number, string]>,
): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  for (const [at, color] of stops) g.addColorStop(at, color);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/** Snow albedo: near-white with cool drift variation and fine grain. */
export function snowColorTexture(): THREE.CanvasTexture {
  const rand = rng(77);
  return makeTexture(
    512,
    (ctx, s) => {
      ctx.fillStyle = '#f4f7fc';
      ctx.fillRect(0, 0, s, s);
      // broad, faint drift tinting
      for (let i = 0; i < 46; i++) {
        const x = rand() * s;
        const y = rand() * s;
        const r = 30 + rand() * 90;
        radial(ctx, x, y, r, [
          [0, 'rgba(168,194,224,0.10)'],
          [1, 'rgba(168,194,224,0)'],
        ]);
      }
      // wind-brushed streaks
      for (let i = 0; i < 220; i++) {
        const x = rand() * s;
        const y = rand() * s;
        const len = 12 + rand() * 58;
        ctx.strokeStyle = `rgba(255,255,255,${0.05 + rand() * 0.12})`;
        ctx.lineWidth = 1 + rand() * 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + len, y + (rand() - 0.5) * 3);
        ctx.stroke();
      }
      // fine grain
      for (let i = 0; i < 5200; i++) {
        const v = rand() > 0.5 ? 255 : 165;
        ctx.fillStyle = `rgba(${v},${v + (v === 255 ? 0 : 18)},${v + (v === 255 ? 0 : 32)},${
          0.05 + rand() * 0.13
        })`;
        const r = rand() * 1.5 + 0.3;
        ctx.fillRect(rand() * s, rand() * s, r, r);
      }
    },
    { repeat: true },
  );
}

/** Snow height: low drifts + high-frequency grain for bump mapping. */
export function snowBumpTexture(): THREE.CanvasTexture {
  const rand = rng(78);
  return makeTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 28; i++) {
        const x = rand() * s;
        const y = rand() * s;
        const r = 20 + rand() * 50;
        radial(ctx, x, y, r, [
          [0, `rgba(${rand() > 0.5 ? '255,255,255' : '30,30,30'},0.22)`],
          [1, 'rgba(128,128,128,0)'],
        ]);
      }
      for (let i = 0; i < 9000; i++) {
        const v = 70 + Math.floor(rand() * 120);
        ctx.fillStyle = `rgba(${v},${v},${v},0.5)`;
        ctx.fillRect(rand() * s, rand() * s, 1, 1);
      }
    },
    { srgb: false, repeat: true },
  );
}

export type WrapStyle = 'stripes' | 'dots' | 'plaid' | 'stars';

/** Gift wrap: pattern + paper grain. Returns a color map used also as a fine bump. */
export function wrapTexture(
  base: number,
  accent: number,
  style: WrapStyle,
): THREE.CanvasTexture {
  const rand = rng(base ^ accent ^ style.length);
  return makeTexture(256, (ctx, s) => {
    ctx.fillStyle = hex(base);
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = hex(accent);
    ctx.strokeStyle = hex(accent);
    if (style === 'stripes') {
      for (let x = 0; x < s; x += 42) {
        ctx.globalAlpha = 0.5;
        ctx.fillRect(x, 0, 15, s);
        ctx.globalAlpha = 0.85;
        ctx.fillRect(x + 20, 0, 3, s);
      }
    } else if (style === 'dots') {
      ctx.globalAlpha = 0.62;
      for (let y = 18; y < s; y += 38) {
        for (let x = 18; x < s; x += 38) {
          ctx.beginPath();
          ctx.arc(x + ((y / 38) % 2) * 12, y, 7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (style === 'plaid') {
      ctx.globalAlpha = 0.28;
      for (let x = 0; x < s; x += 64) ctx.fillRect(x, 0, 22, s);
      for (let y = 0; y < s; y += 64) ctx.fillRect(0, y, s, 22);
      ctx.globalAlpha = 0.6;
      for (let x = 10; x < s; x += 64) ctx.fillRect(x, 0, 3, s);
      for (let y = 10; y < s; y += 64) ctx.fillRect(0, y, s, 3);
    } else {
      ctx.globalAlpha = 0.7;
      for (let y = 20; y < s; y += 44) {
        for (let x = 20; x < s; x += 44) {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(Math.PI / 4);
          ctx.fillRect(-6, -6, 12, 12);
          ctx.restore();
        }
      }
    }
    ctx.globalAlpha = 1;
    // fine paper fibres
    for (let i = 0; i < 3200; i++) {
      const light = rand() > 0.5;
      ctx.fillStyle = light
        ? `rgba(255,255,255,${0.03 + rand() * 0.08})`
        : `rgba(20,12,8,${0.03 + rand() * 0.07})`;
      ctx.fillRect(rand() * s, rand() * s, 1, 1 + rand() * 2);
    }
  });
}

/** Gingerbread cookie surface: toasted grain and tiny baked holes. */
export function cookieTexture(): THREE.CanvasTexture {
  const rand = rng(4242);
  return makeTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#a0683d';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 60; i++) {
        radial(ctx, rand() * s, rand() * s, 14 + rand() * 34, [
          [0, 'rgba(86,46,20,0.16)'],
          [1, 'rgba(86,46,20,0)'],
        ]);
      }
      for (let i = 0; i < 2600; i++) {
        const light = rand() > 0.55;
        ctx.fillStyle = light
          ? `rgba(255,214,160,${0.05 + rand() * 0.12})`
          : `rgba(66,34,14,${0.05 + rand() * 0.14})`;
        const r = 0.5 + rand() * 1.6;
        ctx.fillRect(rand() * s, rand() * s, r, r);
      }
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = `rgba(58,28,12,${0.18 + rand() * 0.2})`;
        ctx.beginPath();
        ctx.arc(rand() * s, rand() * s, 0.6 + rand() * 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    { repeat: true },
  );
}

/** Dark cookie roof with overlapping scalloped shingles. */
export function roofTexture(): THREE.CanvasTexture {
  const rand = rng(99);
  return makeTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#6b3a22';
      ctx.fillRect(0, 0, s, s);
      const rows = 6;
      const rh = s / rows;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * 22;
        for (let x = -44; x < s + 44; x += 44) {
          const y = r * rh;
          const tone = 74 + Math.floor(rand() * 26);
          ctx.fillStyle = `rgb(${tone + 18},${tone * 0.62},${tone * 0.38})`;
          ctx.beginPath();
          ctx.moveTo(x + offset, y);
          ctx.lineTo(x + offset + 44, y);
          ctx.lineTo(x + offset + 40, y + rh * 0.78);
          ctx.quadraticCurveTo(x + offset + 22, y + rh * 1.06, x + offset + 4, y + rh * 0.78);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(40,18,8,0.45)';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255,190,120,0.16)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(x + offset + 2, y + 2);
          ctx.lineTo(x + offset + 42, y + 2);
          ctx.stroke();
        }
      }
    },
    { repeat: true },
  );
}

export function brickTexture(): THREE.CanvasTexture {
  const rand = rng(31337);
  return makeTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#b36043';
      ctx.fillRect(0, 0, s, s);
      const bh = 32;
      const bw = 64;
      for (let row = 0; row < s / bh; row++) {
        const off = (row % 2) * (bw / 2);
        for (let x = -bw; x < s + bw; x += bw) {
          const v = 150 + Math.floor(rand() * 36);
          ctx.fillStyle = `rgb(${v + 24},${Math.floor(v * 0.55)},${Math.floor(v * 0.38)})`;
          ctx.fillRect(x + off + 2, row * bh + 2, bw - 4, bh - 4);
        }
      }
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = `rgba(60,24,14,${0.04 + rand() * 0.1})`;
        ctx.fillRect(rand() * s, rand() * s, 1, 1);
      }
    },
    { repeat: true },
  );
}

export function barkTexture(): THREE.CanvasTexture {
  const rand = rng(5150);
  return makeTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#6a4c33';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 150; i++) {
        const x = rand() * s;
        const w = 1 + rand() * 4;
        ctx.strokeStyle = `rgba(${rand() > 0.5 ? '38,24,14' : '150,108,66'},${
          0.16 + rand() * 0.26
        })`;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        for (let y = 0; y <= s; y += 16) {
          ctx.lineTo(x + Math.sin(y * 0.08 + i) * 3, y);
        }
        ctx.stroke();
      }
    },
    { repeat: true },
  );
}

export function needleTexture(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const rand = rng(808);
  const draw = (ctx: CanvasRenderingContext2D, s: number, color: boolean): void => {
    ctx.fillStyle = color ? '#153c26' : '#808080';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 1100; i++) {
      const x = rand() * s;
      const y = rand() * s;
      const len = 3 + rand() * 10;
      const a = rand() * Math.PI;
      if (color) {
        const light = rand() > 0.5;
        ctx.strokeStyle = light
          ? `rgba(112,164,96,${0.08 + rand() * 0.2})`
          : `rgba(3,24,13,${0.12 + rand() * 0.24})`;
      } else {
        const v = 70 + Math.floor(rand() * 120);
        ctx.strokeStyle = `rgba(${v},${v},${v},0.55)`;
      }
      ctx.lineWidth = 0.6 + rand();
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.stroke();
    }
  };
  return {
    map: makeTexture(256, (ctx, s) => draw(ctx, s, true), { repeat: true }),
    bump: makeTexture(256, (ctx, s) => draw(ctx, s, false), {
      srgb: false,
      repeat: true,
    }),
  };
}

/** Curly high-frequency bump for fleece. */
export function woolBumpTexture(): THREE.CanvasTexture {
  const rand = rng(606);
  return makeTexture(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 240; i++) {
        const x = rand() * s;
        const y = rand() * s;
        const r = 3 + rand() * 9;
        const v = rand() > 0.5 ? 190 : 55;
        ctx.strokeStyle = `rgba(${v},${v},${v},0.4)`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, r, rand() * Math.PI, Math.PI * (1.2 + rand()));
        ctx.stroke();
      }
    },
    { srgb: false, repeat: true },
  );
}

/** Warm window with a bright top and soft leading shadows. */
export function windowTexture(): THREE.CanvasTexture {
  const rand = rng(5150);
  return makeTexture(128, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, '#fff6c8');
    g.addColorStop(0.45, '#ffd98a');
    g.addColorStop(1, '#f5a84e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    radial(ctx, s * 0.3, s * 0.25, s * 0.7, [
      [0, 'rgba(255,255,230,0.5)'],
      [1, 'rgba(255,255,230,0)'],
    ]);
    ctx.fillStyle = 'rgba(120,60,20,0.10)';
    for (let i = 0; i < 90; i++) {
      ctx.fillRect(rand() * s, rand() * s, 1, 1);
    }
  });
}

export function moonTexture(): THREE.CanvasTexture {
  const rand = rng(2024);
  return makeTexture(512, (ctx, s) => {
    ctx.fillStyle = '#efe9d2';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 60; i++) {
      const x = rand() * s;
      const y = rand() * s * 0.8 + s * 0.1;
      const r = 5 + rand() * 30;
      radial(ctx, x, y, r, [
        [0, 'rgba(118,112,94,0.30)'],
        [0.65, 'rgba(150,145,124,0.20)'],
        [0.86, 'rgba(255,252,230,0.28)'],
        [1, 'rgba(255,252,230,0)'],
      ]);
    }
  });
}

/** Six-armed crystalline flake with side branches. */
export function snowflakeTexture(): THREE.CanvasTexture {
  return makeTexture(128, (ctx, s) => {
    ctx.translate(s / 2, s / 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineCap = 'round';
    for (let arm = 0; arm < 6; arm++) {
      ctx.save();
      ctx.rotate((arm * Math.PI) / 3);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -48);
      ctx.stroke();
      ctx.lineWidth = 2;
      for (const [y, len] of [
        [-18, 11],
        [-30, 9],
        [-40, 6],
      ] as Array<[number, number]>) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(-len, y - len * 0.75);
        ctx.moveTo(0, y);
        ctx.lineTo(len, y - len * 0.75);
        ctx.stroke();
      }
      ctx.restore();
    }
    radial(ctx, 0, 0, 16, [
      [0, 'rgba(255,255,255,0.95)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
  });
}

export function glintTexture(): THREE.CanvasTexture {
  return makeTexture(64, (ctx, s) => {
    radial(ctx, s / 2, s / 2, s / 2, [
      [0, 'rgba(255,255,255,1)'],
      [0.2, 'rgba(255,255,255,0.85)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(s / 2, 2);
    ctx.lineTo(s / 2, s - 2);
    ctx.moveTo(2, s / 2);
    ctx.lineTo(s - 2, s / 2);
    ctx.stroke();
  });
}

export function flareTexture(): THREE.CanvasTexture {
  return makeTexture(256, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, s, 0);
    g.addColorStop(0, 'rgba(255,210,130,0)');
    g.addColorStop(0.5, 'rgba(255,226,170,0.8)');
    g.addColorStop(1, 'rgba(255,210,130,0)');
    ctx.fillStyle = g;
    const v = ctx.createLinearGradient(0, 0, 0, s);
    v.addColorStop(0, 'rgba(255,255,255,0)');
    v.addColorStop(0.5, 'rgba(255,255,255,1)');
    v.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, s, s);
  });
}

export function softShadowTexture(): THREE.CanvasTexture {
  return makeTexture(128, (ctx, s) => {
    radial(ctx, s / 2, s / 2, s / 2, [
      [0, 'rgba(16,24,44,0.48)'],
      [0.55, 'rgba(16,24,44,0.22)'],
      [1, 'rgba(16,24,44,0)'],
    ]);
  });
}

export function smokeTexture(): THREE.CanvasTexture {
  const rand = rng(1212);
  return makeTexture(128, (ctx, s) => {
    for (let i = 0; i < 9; i++) {
      const a = rand() * Math.PI * 2;
      const d = rand() * s * 0.18;
      radial(
        ctx,
        s / 2 + Math.cos(a) * d,
        s / 2 + Math.sin(a) * d,
        s * (0.16 + rand() * 0.16),
        [
          [0, 'rgba(226,231,240,0.42)'],
          [1, 'rgba(210,218,232,0)'],
        ],
      );
    }
  });
}

export function glowTexture(inner: string, mid: string): THREE.CanvasTexture {
  return makeTexture(128, (ctx, s) => {
    radial(ctx, s / 2, s / 2, s / 2, [
      [0, inner],
      [0.35, mid],
      [1, 'rgba(0,0,0,0)'],
    ]);
  });
}