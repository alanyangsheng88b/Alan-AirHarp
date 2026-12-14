## Why

V1.38 groups all tools, but phone piano input is blocked by its layout, a slow light-string worklet can stall an unrelated piano launch, and controlled profiles expose gesture, rendering and signal-display errors.

## What Changes

- Keep five existing stages and legacy links; make the primary instrument and contextual controls easier to reach.
- Fix fast piano gestures, dependent audio startup, and the phone piano input strip with reproducible end-to-end checks.
- Maintain visual quality and lower redundant WebGL work; preserve isolated narrow peaks in the audio lab.
- Safeguard older projects from partial or out-of-order imports.
- Ship only to a separate branch and owner-private preview.

## Capabilities

### New Capabilities

- `music-workbench`: Responsive performance, truthful measurement and non-destructive project interchange in the five workspaces.

### Modified Capabilities

None. Legacy routes and project formats remain supported.

## Impact

Existing browser input, Web Audio, renderer, project load and five-studio shell; no new backend or permissions.
