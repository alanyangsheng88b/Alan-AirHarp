# Piano Studio V1.31 integration
- V1.30 base retained. New VJ scene appended at index 20, shared renderer and AudioEngine route.
- Procedural additive piano with polyphony, sustain and track 10 routing; no licensed sample assets.
- MIDI 0/1 PPQN import, MIDI export, basic uncompressed MusicXML, original practice score, multi-input and generated hand illustration.
- Score display is a teaching sketch, not complete engraved notation; MusicXML repeats, transposition, ties, tempo changes and MXL are not interpreted. MIDI import does not interpret CC64; live CC64 is supported where Web MIDI is available.
- DAW handoff creates a new empty track with existing pluck sound; pitch limited to existing editor 48–84 and current meter/BPM. Native piano instrument persistence/offline rendering and fully shared DAW Transport remain to be integrated. Existing VJ capture can record the Three scene and shared audio; score UI is outside the recording canvas.
- Real-device verification and production deployment must be confirmed separately.
