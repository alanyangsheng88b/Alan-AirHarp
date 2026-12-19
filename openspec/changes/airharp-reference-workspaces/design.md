## Context

The five supplied references show a dark left navigation rail, blue-violet active tooling, a substantial center work surface, status and transport controls near the stage, and instrument-specific controls to the right. Mobile prioritizes the actual playing or monitoring surface before desktop chrome.

## Decisions

- Move existing DOM controls where possible. Preserve event wiring, projects, imported media and real instrument/audio APIs.
- Use SVG for interface icons and sensible, non-blocking stage adornment. No reference image is a substitute for a user-operable tool.
- Search the ten implemented tools only, not songs or projects that were never indexed. Control/Command+K opens a real modal and closing restores focus.
- Keep opt-in camera privacy and truthful tracking/permission state, including the no-camera route.
- Test existing deep links, touch keyboard and launch behavior; identify cloud browser checks separately from device validation.

## Risks / Trade-offs

The illustrated references are a visual target, not a feature inventory. Do not imply the blueprints' sample sounds, artists, simulated camera testimonials or FPS counters are real. Keep dark/light contrast and mobile overflow under regression tests.
