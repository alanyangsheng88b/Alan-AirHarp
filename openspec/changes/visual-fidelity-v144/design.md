## Implementation boundaries

Keep the existing rendering host and all scenario identifiers. The mesh layer owns contour and surface detail. The compositor owns bright-pass extraction and resolving glows. The desk owns actual canvas sizing and displayed quality, without changing the preset schema. Preserve the lightweight/no-opt-in paths for phones and shared consumers such as the existing piano shot.

Software Chromium results indicate real WebGL rendering, not hardware frame rate. Compare scenes with an identical viewport and selected quality. Record geometry and draw counts separately from post-processing workload and canvas dimensions.
