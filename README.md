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

## What you get

- **Tree**: six displaced foliage tiers with ragged branch tips plus ~700
  instanced branch tufts, trunk, plinth, and wrapped gifts with ribbons.
- **Decor**: reflective ornaments nestled on the outer branch surface, a golden
  garland helix, 300 twinkling fairy lights, and a glowing extruded star topper.
- **Atmosphere**: three lighting modes (Dusk / Night / Festive), bloom glow,
  snowfall, starfield, and a snowy ground plane.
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
| `src/scene.ts` | renderer, lights, fog, bloom composer, lighting modes |
| `src/tree.ts` | procedural foliage tiers + branch tufts |
| `src/decor.ts` | ornaments, garland, lights, star, gifts |
| `src/dog.ts` | procedural cavoodle: run/sit/lie/sniff behaviors, tap-to-bark |
| `src/sheep.ts` | procedural flock: graze/walk/rest/lamb-hop behaviors, tap-to-bleat |
| `src/assets/barks/` | seven real bark samples (OGG/Vorbis), randomly picked per tap; synth fallback if fetch fails |
| `src/assets/sheep/` | three real bleat samples (OGG/Vorbis) picked at random per tap + the full 7s take kept as source material |
| `src/snow.ts` | falling snow particles |
| `src/cameraRig.ts` | orbit controls, idle drift, presets, auto-orbit |
| `src/ui.ts` | collapsible control panel |