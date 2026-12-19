# V1.32 incremental implementation
- CI: 21 scenes expected, branch push coverage.
- MIDI CC64 durations, MusicXML tempo directions, ties, transposition; practice segment, nearest onset and actual timing metrics, local score persistence.
- Extended piano note project validation and dynamic DAW/clip display; DAW handoff still uses existing pluck instrument.
- Score overlay in VJ recording uses a 2D capture canvas, not a second WebGL renderer; camera gesture and generated contact illustration remain distinct.
- No external sampled piano assets, full engraving, full repeat interpretation, skeletal IK, native piano instrument/offline parity, unified Transport or real device validation in this increment. Water option is color theme only.

## Follow-up implementation
- Optional Salamander Grand Piano V3, three actual sampled velocity layers via pinned MP3 URLs, user-triggered score preload, persistent compressed cache, bounded decoded cache and procedural fallback. No sample download/decoding has been manually verified on a real device.
- Native piano track instrument, existing transport dispatch and DSP graph, track mixer, project validation and expanded offline rendering. Uses same loaded sample buffers or procedural fallback; sample persistence is browser cache, not embedded in project. Import maps score seconds against the existing project tempo map; note duration still capped at one bar.

## Mobile refinement
- Piano-first layout: score and touch keys above collapsed import/device/settings, performance/teaching/VJ modes, in-page immersive layout, responsive score raster and position slider. Existing VJ controls remain accessible when not in immersive mode.
- Piano-specific closer camera, higher device-resolution target, reduced bloom and disabled history ghosting; actual score hand assignment drives illustrative hands, with a cabinet and corrected roll widths.
- Finger numbers are chord-local heuristics, not a full IK solver. Mobile browser tests are synthetic, not physical Safari.

- Piano sound anatomy mode uses existing post-fader track 10 PCM tap and Hann FFT, measured harmonic peaks for a single held pitch, RMS history and real waveform. Note names and fundamental are note-event references, not polyphonic pitch detection; other sounds routed to track 10 will also be included.
