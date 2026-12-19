## Why
Starting the piano camera and switching input mode used disconnected UI state. The previous “calibrate” action reset tracking and accepted the next available pose. The cold synthetic sound and some legacy CI flows also had avoidable stalls.

## What Changes
- Unify input selection, camera permission and cancellation, and guided no-sound calibration in the existing piano workbench.
- Harden ten-finger tracking under motion and occlusion and keep touch, keyboard, MIDI and other instruments usable without capture.
- Keep one shared score for playback, practice and export; support reversible section/hand-selective transpose and onset quantization without altering the source file or recorded take.
- Improve rendering and fallback audio without replacing the original instrument. Publish a source-identifiable owner-private preview on a separate branch.

## Capabilities
### New Capabilities
- `airharp-gesture-studio`: camera lifecycle, calibration, playable input alternatives and shared score editing.

## Impact
Piano workbench, video-frame processing, visual/audio playback, score/MIDI and QA. The current preview, official site, and main remain unchanged.
