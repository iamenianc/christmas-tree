# Christmas Tree — interactive 3D scene

A festive, free-orbit 3D Christmas tree built with TypeScript + Three.js + Vite.
No backend: the scene (foliage, ornaments, garland, star, gifts, snow) is
generated procedurally at load. The only binary assets are real animal sounds —
seven dog barks in `src/assets/barks/` and three sheep bleats in
`src/assets/sheep/` (all Vorbis) — played at random when the cavoodle or
flock is tapped.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
```

```bash
npm run build      # typecheck + production bundle into dist/
npm run preview    # serve the production bundle
```

## Visual checks

There are no automated visual tests or video capture for this scene —
visuals are verified by human eyes only. To check a change, run
`npm run dev` (or `npm run preview` against the production bundle) and
look at it yourself.

## What you get

- **Tree**: six displaced foliage tiers with needle/bump texture, ragged
  branch tips, ~700 instanced frosted tufts, bark trunk, and a red tree skirt
  with gold trim.
- **Decor**: clear-coated ornaments with gold hanging caps, a golden garland
  helix threaded with beads, 300 twinkling fairy lights, a glowing star
  topper with anamorphic flare, and gifts in procedural striped/dotted/plaid
  wrap with satin ribbons.
- **Landscape**: rolling snow terrain with layered albedo and fine bump,
  a seeded ring of frosted pines and snow-capped rocks, gradient twilight
  sky, textured moon, twinkling stars, and sparse snow-sparkle glints.
- **Buildings & animals**: a gingerbread cottage with cookie/roof/brick
  textures, icing icicles, wreath, lit windows and warm light pools; a
  smooth-furred cavoodle, a horned sheep flock with a belled lead ewe, and a
  prancing reindeer with breath vapor and a glowing nose.
- **Atmosphere**: three lighting modes (Dusk / Night / Festive), soft moon
  shadows, bloom glow, vignette grade, snowfall with Off / Light / Medium /
  Heavy density presets (default Medium), and a snow-globe shell on max
  zoom-out.
- **Camera**: OrbitControls with damping, subtle idle drift that yields
  instantly to input, slow auto-orbit toggle, and four smooth camera presets
  (Full / Star / Ornaments / Gifts).
- **UI**: collapsible panel with lighting, atmosphere, viewpoint and
  hide-UI controls; responsive down to phone viewports.
- **Performance**: adaptive quality stages (pixel-ratio cap → bloom off →
  sub-native render scale) kick in automatically on slow devices.

## Source layout

| file | role |
| --- | --- |
| `src/main.ts` | bootstrap, frame loop, adaptive quality |
| `src/scene.ts` | renderer, gradient sky, lights, shadows, fog, post-processing |
| `src/textures.ts` | procedural canvas textures: snow, needles, wrap, cookie, roof, brick, wool, moon, flakes |
| `src/landscape.ts` | merged frosted pine ring and snow-capped rocks |
| `src/tree.ts` | procedural foliage tiers + branch tufts |
| `src/decor.ts` | ornaments, garland, lights, star, gifts |
| `src/gingerbread.ts` | gingerbread cottage, icing, windows, smoke, light pools |
| `src/dog.ts` | procedural cavoodle: run/sit/lie/sniff behaviors, tap-to-bark |
| `src/sheep.ts` | procedural flock: graze/walk/rest/lamb-hop behaviors, tap-to-bleat |
| `src/reindeer.ts` | prancing reindeer, antlers, glowing nose, breath vapor |
| `src/globe.ts` | zoom-gated glass snow-globe shell |
| `src/footprints.ts` | instanced pressed-snow footprint pool |
| `src/assets/barks/` | seven real bark samples (OGG/Vorbis), randomly picked per tap; synth fallback if fetch fails |
| `src/assets/sheep/` | three real bleat samples (OGG/Vorbis) picked at random per tap + the full 7s take kept as source material |
| `src/snow.ts` | falling snow particles |
| `src/cameraRig.ts` | orbit controls, idle drift, presets, auto-orbit |
| `src/ui.ts` | collapsible control panel |