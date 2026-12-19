## Why

V1.42 introduced a close-up but mobile feedback exposes an unnatural reach (G4 + F5), adjacent-hand overlap, and flat palm-to-wrist and finger shapes. These are real 3D geometry and pose problems, not a preview layout problem.

## What Changes

- Rework the mirrored playing-hand silhouette, fingers, and wrist transition without changing the projected camera gesture overlay.
- Treat exaggerated reaches and close-hand chords explicitly while preserving piano sound, touch, key lights, score playback, and normal sustained fingering.
- Exercise the reported positions on the real renderer with representative phone input and capture reproducible frames.

## Impact

- Affected spec: piano-hand-performance
- Affected code: procedural 3D hands, pose solver, piano browser QA
- No project format, permission, or audio pipeline changes
