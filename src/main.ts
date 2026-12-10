import * as THREE from 'three';
import { createTreeScene, type LightingMode, type TreeScene } from './scene';
import { buildTree } from './tree';
import { buildDecorations } from './decor';
import { createDog } from './dog';
import { createFlock } from './sheep';
import { createReindeer } from './reindeer';
import { createFootprints } from './footprints';
import { createGlobe, globeRevealForDistance, GLOBE_CENTER } from './globe';
import { createSnow } from './snow';
import { createSnowMessage } from './message';
import { createGingerbreadHouse } from './gingerbread';
import { createSnowFight } from './snowfight';
import { createCameraRig } from './cameraRig';
import { buildUI } from './ui';

function showFallback(message: string): void {
  const box = document.createElement('div');
  box.className = 'fallback';
  box.textContent = message;
  document.body.appendChild(box);
}

/** Fade out the HTML boot veil once the scene has genuinely rendered. */
function dismissBoot(): void {
  const boot = document.getElementById('boot');
  document.body.classList.remove('booting');
  if (!boot) return;
  boot.classList.add('is-ready');
  boot.setAttribute('aria-hidden', 'true');
  window.setTimeout(() => {
    boot.style.display = 'none';
  }, 750);
}

/** Ground the solid, lit meshes with real shadows; skip glows, glass and
 *  invisible hit proxies. */
function enableShadows(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const skip = mats.some((m) => {
      const basic = (m as THREE.MeshBasicMaterial).isMeshBasicMaterial === true;
      return basic || (m.transparent && m.opacity < 0.99);
    });
    if (skip) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  });
}

function main(): void {
  const bootStart = performance.now();
  const canvas = document.getElementById('scene') as HTMLCanvasElement | null;
  if (!canvas) {
    dismissBoot();
    showFallback('Missing #scene canvas.');
    return;
  }

  let treeScene: TreeScene;
  try {
    treeScene = createTreeScene(canvas);
  } catch (error) {
    console.error(error);
    dismissBoot();
    showFallback('WebGL could not start on this device.');
    return;
  }

  const tree = buildTree();
  treeScene.scene.add(tree.group);
  enableShadows(tree.group);

  const decor = buildDecorations(tree);
  treeScene.scene.add(decor.group);
  enableShadows(decor.group);

  const dog = createDog(decor.giftSpots, treeScene.camera);
  treeScene.scene.add(dog.group);
  enableShadows(dog.group);

  const flock = createFlock();
  treeScene.scene.add(flock.group);
  enableShadows(flock.group);

  // a red-nosed reindeer prances a circle at the snow rim, close to the glass
  const reindeer = createReindeer();
  treeScene.scene.add(reindeer.group);
  enableShadows(reindeer.group);

  // footprints trail behind the dog and the flock across the snow
  const prints = createFootprints();
  treeScene.scene.add(prints.group);

  // the whole scene lives inside a giant snow globe; the glass only shows
  // itself once the camera pulls all the way back
  const globe = createGlobe();
  treeScene.scene.add(globe.mesh);
  interface PrintTracker {
    obj: THREE.Object3D;
    lastX: number;
    lastZ: number;
    dist: number;
    side: number;
    scale: number;
  }
  const trackers: PrintTracker[] = [
    {
      obj: dog.group,
      lastX: dog.group.position.x,
      lastZ: dog.group.position.z,
      dist: 0,
      side: 1,
      scale: 1,
    },
    {
      obj: reindeer.group,
      lastX: reindeer.group.position.x,
      lastZ: reindeer.group.position.z,
      dist: 0,
      side: 1,
      scale: 1.25,
    },
  ];
  flock.group.children.forEach((child, i) => {
    trackers.push({
      obj: child,
      lastX: child.position.x,
      lastZ: child.position.z,
      dist: 0,
      side: 1,
      scale: i < 5 ? 0.8 : 0.5,
    });
  });

  const snow = createSnow(tree.radiusAt);
  treeScene.scene.add(snow.points);
  treeScene.scene.add(snow.glints);

  // message engraved into the foreground snow over ~15 s
  const message = createSnowMessage(new THREE.Vector3(2.6, 0, 3.6), treeScene.camera);
  treeScene.scene.add(message.group);
  // the preview card carries only the one greeting line: hide the snow writing
  if (new URLSearchParams(window.location.search).has('preview')) {
    message.group.visible = false;
  }

  // gingerbread cottage out in the open snow field, lit from within
  const house = createGingerbreadHouse(
    new THREE.Vector3(2.5, 0, -14.3),
    treeScene.camera,
  );
  treeScene.scene.add(house.group);
  enableShadows(house.group);
  const attnTip = new THREE.Vector3();

  // boy + snowman snowball fight on the rear-left slope, seamless 60 s loop
  const fight = createSnowFight();
  treeScene.scene.add(fight.group);
  enableShadows(fight.group);

  const rig = createCameraRig(treeScene.camera, canvas);
  const adaptiveQuality = !new URLSearchParams(window.location.search).has('noadapt');

  let elapsed = 0;
  let lastTime = performance.now();
  let warmupFrames = 0;
  let bootDismissed = false;
  // snow is hidden at launch; five seconds in the fall fades in and stays
  let snowLatched = false;
  let snowAppear = 0;
  // review hooks: setAnimTime pins a deterministic cycle time and freezes the
  // real-time clock; passing null resumes normal playback with the saved view
  let reviewT: number | null = null;
  let reviewCam = false;
  let savedView: { pos: THREE.Vector3; tgt: THREE.Vector3 } | null = null;
  // adaptive quality: shed resolution, then bloom, on persistently slow devices
  let qualityStage = 0;
  let sampleFrames = 0;
  let sampleTime = 0;

  const frame = (): void => {
    const now = performance.now();
    const rawDt = (now - lastTime) / 1000;
    // wall-clock step (capped for tab-return spikes): behavior timers, particles
    // and snow must land on schedule even when frames are seconds apart
    const wallDt = Math.min(rawDt, 0.5);
    lastTime = now;
    const frozen = reviewT !== null;
    if (!frozen) elapsed += wallDt;
    if (!frozen) {
      decor.update(elapsed, wallDt);
      // relay the writing edge so the dog drops everything and goes to watch
      // the message appear in the snow (null once writing is done)
      dog.setAttention(
        message.isWriting() && message.tipWorld(attnTip) ? attnTip : null,
      );
      dog.update(wallDt, elapsed);
      flock.update(wallDt, elapsed);
      reindeer.update(wallDt, elapsed);
      for (const t of trackers) {
        const p = t.obj.position;
        const dx = p.x - t.lastX;
        const dz = p.z - t.lastZ;
        const step = Math.hypot(dx, dz);
        if (step < 0.0001) continue;
        t.dist += step;
        t.lastX = p.x;
        t.lastZ = p.z;
        if (t.dist >= 0.32) {
          t.dist = 0;
          t.side *= -1;
          const nx = -dz / step;
          const nz = dx / step;
          prints.stamp(
            p.x + nx * t.side * 0.07,
            p.z + nz * t.side * 0.07,
            t.obj.rotation.y,
            t.scale,
          );
        }
      }
      prints.update(wallDt);
      snow.update(wallDt, elapsed);
      message.update();
      house.update(wallDt, elapsed);
      // camera transitions run on wall-clock time so slow frames still land on target
      if (!reviewCam) rig.update(rawDt, elapsed);
      if (!snowLatched && elapsed >= 5) snowLatched = true;
      if (snowLatched && snowAppear < 1) {
        snowAppear = Math.min(1, snowAppear + wallDt / 2.2);
        snow.setAppear(snowAppear * snowAppear * (3 - 2 * snowAppear));
      }
    }
    fight.update(frozen && reviewT !== null ? reviewT : elapsed);
    // fog slides back with the camera so zoomed-out views keep the tree clear
    treeScene.setFogForDistance(
      treeScene.camera.position.distanceTo(rig.controls.target),
    );
    // flakes share the scene fog so distant snow dissolves into the air
    const sceneFog = treeScene.scene.fog as THREE.Fog | null;
    if (sceneFog) snow.setFog(sceneFog.near, sceneFog.far, sceneFog.color);
    const reveal = globeRevealForDistance(
      treeScene.camera.position.distanceTo(GLOBE_CENTER),
    );
    globe.setReveal(reveal);
    snow.setSpread(reveal);
    treeScene.render();

    // warm-up gate: a few real frames compile shaders and populate the
    // composer before the veil lifts, then the dive starts under the fade
    warmupFrames++;
    if (!bootDismissed && warmupFrames >= 3 && now - bootStart >= 650) {
      bootDismissed = true;
      rig.beginIntro();
      dismissBoot();
    }

    sampleFrames++;
    sampleTime += rawDt;
    if (
      !frozen &&
      adaptiveQuality &&
      ((sampleTime >= 2 && sampleFrames >= 6) || sampleTime >= 8)
    ) {
      const fps = sampleFrames / sampleTime;
      if (fps < 28 && qualityStage === 0) {
        qualityStage = 1;
        treeScene.setQualityStage(1);
      } else if (fps < 20 && qualityStage === 1) {
        qualityStage = 2;
        treeScene.setQualityStage(2);
      } else if (fps < 15 && qualityStage === 2) {
        qualityStage = 3;
        treeScene.setQualityStage(3);
      }
      sampleFrames = 0;
      sampleTime = 0;
    }
  };
  treeScene.renderer.setAnimationLoop(frame);

  // perf probe: ?perf=1 exposes scene handles for measurement and checks
  if (new URLSearchParams(window.location.search).has('perf')) {
    const w = window as unknown as Record<string, unknown>;
    w.__perf = treeScene;
    w.__rig = rig;
    w.__flock = flock;
    w.__reindeer = reindeer;
    w.__dog = dog;
    w.__decor = decor;
    w.__snow = snow;
    w.__fight = fight;
  }

  const resize = (): void => {
    treeScene.resize(window.innerWidth, window.innerHeight);
    // point sprites scale with the device-pixel viewport height
    snow.setSize(canvas.height);
    // orientation / platform changes re-frame the scene until the user takes over
    rig.refit();
  };
  window.addEventListener('resize', resize);
  resize();

  // ---- deterministic review hooks (inert unless called) -----------------
  const wHooks = window as unknown as Record<string, unknown>;
  wHooks.setAnimTime = (t: number | null): void => {
    reviewT =
      typeof t === 'number' && Number.isFinite(t)
        ? Math.min(60, Math.max(0, t))
        : null;
    if (reviewT === null && savedView) {
      treeScene.camera.position.copy(savedView.pos);
      rig.controls.target.copy(savedView.tgt);
      savedView = null;
      reviewCam = false;
    }
    treeScene.render();
  };
  wHooks.setReviewCamera = (mode: string): void => {
    reviewCam = true;
    if (!savedView) {
      savedView = {
        pos: treeScene.camera.position.clone(),
        tgt: rig.controls.target.clone(),
      };
    }
    if (mode === 'closeup') {
      // front-side framing of the boy+snowman zone on the rear-left slope
      treeScene.camera.position.set(-9.25, 1.6, -2.1);
      rig.controls.target.set(-14.85, -0.1, -6.3);
    } else {
      // wide view: tree centre, gingerbread house right, fight zone left
      treeScene.camera.position.set(18, 11, 22);
      rig.controls.target.set(-3, 0.5, -5);
    }
    treeScene.camera.lookAt(rig.controls.target);
    treeScene.render();
  };

  // tap (not drag) on the dog makes it bark
  const raycaster = new THREE.Raycaster();
  let downX = 0;
  let downY = 0;
  let downAt = 0;
  canvas.addEventListener('pointerdown', (e) => {
    downX = e.clientX;
    downY = e.clientY;
    downAt = performance.now();
  });
  canvas.addEventListener('pointerup', (e) => {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 8) return;
    if (performance.now() - downAt > 500) return;
    raycaster.setFromCamera(
      new THREE.Vector2(
        (e.clientX / window.innerWidth) * 2 - 1,
        -(e.clientY / window.innerHeight) * 2 + 1,
      ),
      treeScene.camera,
    );
    // nearest tap wins: baubles hop, gifts open, dog barks, sheep bleat
    const bauble = decor.hitBauble(raycaster);
    if (bauble) {
      decor.bounceBauble(bauble);
      return;
    }
    const dogDist = dog.hitTest(raycaster);
    const gift = decor.hitGift(raycaster);
    const sheep = flock.hitTest(raycaster);
    const taps: Array<{ dist: number; act: () => void }> = [];
    if (gift) taps.push({ dist: gift.dist, act: () => decor.open(gift.group) });
    if (dogDist !== null) taps.push({ dist: dogDist, act: () => dog.bark() });
    if (sheep) taps.push({ dist: sheep.dist, act: () => flock.bleat(sheep.unit) });
    taps.sort((a, b) => a.dist - b.dist);
    taps[0]?.act();
  });

  buildUI({
    onLighting: (mode: LightingMode) => treeScene.setLightingMode(mode),
    onSnowDensity: (level) => snow.setDensity(level),
    onToggleAutoOrbit: (enabled: boolean) => rig.setAutoOrbit(enabled),
    onToggleDrift: (enabled: boolean) => rig.setDrift(enabled),
    onPreset: (presetId: string) => rig.goTo(presetId),
  });
}

main();