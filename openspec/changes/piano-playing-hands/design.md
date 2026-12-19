## Context

Generated fingers, tracked landmarks and sound are separate in the existing piano architecture. These are generated hands for visually demonstrating the score, not motion capture or a fingering recommendation.

## Decisions

- Reuse the same piano scene and actual renderer. Keep mesh and pose modules independent.
- Keep a pitch's finger assignment stable while held where feasible, lock active fingertips to the visibly tilted key surface, and transition at the joints.
- Close-up targets visible played keys, expands for wider chords, and changes only camera position; regular view remains the default.
- Never require camera to play. Do not add fabricated landmarks or render a fake hand when real camera tracking is enabled.
- For true device validation, close models and compare white/black key contact, both hands, rapid release, low-power fallback and phone touch. Headless software rendering is separate evidence.
