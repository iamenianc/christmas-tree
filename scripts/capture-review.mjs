// Deterministic visual review pipeline for the 60 s boy+snowman loop.
//
//   node scripts/capture-review.mjs [--url http://127.0.0.1:5173] [--sheet|--video]
//
// Requires a running server exposing the window.setAnimTime / setReviewCamera
// hooks, plus ffmpeg on PATH (fails loudly otherwise). Run with
// PLAYWRIGHT_BROWSERS_PATH pointed at the local browser cache when needed.
import { chromium } from 'playwright';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const getFlag = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};
const URL_BASE = getFlag('url', 'http://127.0.0.1:5173');
const VIDEO = argv.includes('--video');

const TMP = path.resolve('tmp');
const FRAMES = path.join(TMP, 'frames');
const SHEET = path.join(TMP, 'review-sheet.png');
const OVERVIEW = path.join(TMP, 'review-overview.png');
const MOVIE = path.join(TMP, 'review.mp4');
const FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
const BEATS = [0, 8, 16, 23, 28, 36, 44, 52, 60];

const ff = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' });
if (ff.status !== 0) {
  console.error(
    '[capture-review] ffmpeg is not installed or not on PATH — cannot label or stitch frames. Install ffmpeg and re-run.',
  );
  process.exit(1);
}
if (!fs.existsSync(FONT)) {
  console.error(`[capture-review] label font missing at ${FONT}`);
  process.exit(1);
}

fs.mkdirSync(FRAMES, { recursive: true });
fs.rmSync(path.join(TMP, 'vid'), { recursive: true, force: true });

const browser = await chromium.launch({ args: ['--disable-dev-shm-usage'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(URL_BASE);
console.log('loaded', URL_BASE);
await page.waitForFunction(
  () => !!window.setAnimTime && !!document.querySelector('canvas'),
  undefined,
  // cold SwiftShader shader compilation can take well over a minute
  { timeout: 240000, polling: 500 },
);
console.log('hooks ready');
// let the app pass its launch gates so the scene is fully lit before freezing
await page.waitForTimeout(8000);

const settle = () =>
  page.evaluate(
    () =>
      new Promise((res) => {
        requestAnimationFrame(() => requestAnimationFrame(res));
      }),
  );

const shot = async (file) => {
  await settle();
  await page.screenshot({ path: file, timeout: 60000 });
};

if (VIDEO) {
  const VID = path.join(TMP, 'vid');
  fs.mkdirSync(VID, { recursive: true });
  await page.evaluate(() => window.setReviewCamera('closeup'));
  for (let i = 0; i <= 900; i++) {
    await page.evaluate((t) => window.setAnimTime(t), i / 15);
    await shot(path.join(VID, `f${String(i).padStart(4, '0')}.png`));
    if (i % 150 === 0) console.log('video frame', i);
  }
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-framerate',
      '15',
      '-i',
      path.join(VID, 'f%04d.png'),
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      '20',
      MOVIE,
    ],
    { stdio: 'inherit' },
  );
  console.log('video written:', MOVIE);
} else {
  await page.evaluate(() => window.setReviewCamera('closeup'));
  console.log('camera: closeup');
  const labeled = [];
  for (const t of BEATS) {
    await page.evaluate((tt) => window.setAnimTime(tt), t);
    console.log('beat', t);
    const raw = path.join(FRAMES, `raw_${String(t).replace('.', '_')}.png`);
    const lab = path.join(FRAMES, `lab_${String(t).replace('.', '_')}.png`);
    await shot(raw);
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-i',
        raw,
        '-vf',
        `drawtext=fontfile=${FONT}:text='t=${t}s':fontsize=22:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=5:x=8:y=8`,
        lab,
      ],
      { stdio: 'pipe' },
    );
    labeled.push(lab);
  }
  const inputs = labeled.flatMap((f) => ['-i', f]);
  const fc =
    '[0:v][1:v][2:v]hstack=inputs=3[r0];' +
    '[3:v][4:v][5:v]hstack=inputs=3[r1];' +
    '[6:v][7:v][8:v]hstack=inputs=3[r2];' +
    '[r0][r1][r2]vstack=inputs=3[out]';
  execFileSync(
    'ffmpeg',
    ['-y', ...inputs, '-filter_complex', fc, '-map', '[out]', SHEET],
    { stdio: 'pipe' },
  );
  console.log('sheet written:', SHEET);

  await page.evaluate(() => {
    window.setReviewCamera('overview');
    window.setAnimTime(0);
  });
  await shot(OVERVIEW);
  console.log('overview written:', OVERVIEW);

  for (const f of labeled) fs.rmSync(f, { force: true });
  for (const b of BEATS) {
    fs.rmSync(path.join(FRAMES, `raw_${String(b).replace('.', '_')}.png`), {
      force: true,
    });
  }
}

console.log('console errors:', errors.length, JSON.stringify(errors.slice(0, 5)));
try {
  await browser.close();
} catch {
  /* renderer may already be dead */
}
process.exit(0);