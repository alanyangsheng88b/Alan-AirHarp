## Context

Short landscape screens spent over 200 CSS pixels on branding, mode navigation and duplicate headings. The rhythm transport is intentionally fixed, so only the vertical space *above* it counts.

## Decisions

- Scope the responsive rules to the two tools and to short landscape screens. Put the existing five destinations in a compact rail.
- Keep the transport fixed for rhythm and scene controls next to the live canvas. Leave other modules, original pointer handlers and portrait workspaces unchanged.
- Fit the real VJ canvas to available height rather than crop it or use a static image.
- No orientation-time change to scroll position, hardware assumptions or automatic camera prompts.
- Measure the visible editing area and check pointer hit testing and actual playback. Browser device emulation does not establish physical-device performance.
