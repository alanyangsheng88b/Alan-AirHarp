# THIRD-PARTY-NOTICES

## Air-Synth (v1.9.0)

Original author: **Flavia Gaglio** (2026).

Upstream: https://github.com/flaviagaglio/air-synth

Original license: MIT, reproduced at [LICENSE](LICENSE). The original README is included in [UPSTREAM.md](UPSTREAM.md).

Retained and adapted from upstream:
- src/audio-engine.ts (five engines, their original synthesis implementations, independent reverb/delay/chorus sends, effects and backing track).
- src/gesture-mapping.ts (Air-Synth continuous gesture mapping, six scales).
- src/hand-tracking.ts (MediaPipe Hand Landmarker integration).
- public/worklets/karplus-strong-processor.js and wavetable-processor.js (original AudioWorklets).

New for Alan AirHarp:
- src/harp/geometry.ts (screen-space continuous collision).
- src/harp/visual.ts (Three.js animated strings, particles, bloom).
- src/harp/skeleton.ts (overlay and display-coordinate transforms).
- src/main.ts and src/style.css (dual-mode Chinese interface, plucking and editor).
- src/audio-engine.ts adds pluck voice pooling, switch serialization, output meter and master gain.

Other dependencies: Three.js (MIT), Tone.js (MIT), MediaPipe Tasks Vision (Apache-2.0), Vite (MIT), TypeScript (Apache-2.0).
See each dependency's own distribution license for the corresponding conditions.

This fork is independent of the user's Alan 3D project.

## Salamander Grand Piano V3 audio recordings
Alexander Holm, licensed CC BY 3.0: https://creativecommons.org/licenses/by/3.0/ . Original: https://archive.org/details/SalamanderGrandPianoV3 . MP3 conversion/distribution: https://github.com/darosh/samples-piano-mp3 . The app requests a subset of original velocity layers 6, 11 and 16 via pinned version 1.0.5 on UNPKG; it uses nearest-note resampling and gain/release processing. Samples are not MIT-licensed. The application can cache them locally; no endorsement is implied.
