## Why
The full V1.35 piano studio exists on the feature branch, but the default harp guide hides the piano's no-camera entry. On some ranges computer typing can play hidden keys; quick touch releases can miss their attack. A recent take can also shadow later imported notes in MIDI export.

## What Changes
- Add a first-run piano entry without changing the default harp experience or removing the other tools.
- Align visible keyboard, touch and computer input; preserve polyphony, short taps, local MIDI portability and practice state.
- Improve the responsive workstation, dependable gesture mapping and piano visualization while preserving the original modes.
- Maintain a versioned build, browser regression tests and an independent owner-private preview.

## Capabilities
### New Capabilities
- `piano-workstation`: direct play, portable recordings and responsive access to classic piano tools.

## Impact
Existing piano/gesture/rendering paths. No production URL, default branch, user media, or permission scopes are changed.
