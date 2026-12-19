## Why

Visual Studio geometry and post-processing lose detail at close range. Its high quality option is also bounded by the same desktop framebuffer scale as standard.

## What Changes

- Rebuild representative scene details using real 3D geometry, preserving the scene IDs, note response and preset compatibility.
- Improve emissive highlights and bloom in the visual workbench, with separate effects budgets.
- Make high desktop quality actually increase render resolution; show the measured canvas size. Limit the mobile framebuffer and big desktop targets.

## Impact

Visual Studio scenes, post-processing, and the existing visual desk controls. Piano, sound analysis, other workspaces, production hosting and historical previews keep their existing inputs and behavior.
