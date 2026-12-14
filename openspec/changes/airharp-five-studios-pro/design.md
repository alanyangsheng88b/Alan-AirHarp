## Context

The existing studio shell already maps ten tools to five workspaces. Extend the same DOM, audio graph, scene state and file formats rather than adding separate experiences.

## Decisions

- Separate ready-to-play audio graph state from light-string voice/worklet readiness. Test a held real worklet request and a nonzero piano track plus master PCM.
- Preserve visual geometry and blend layers; measure draw calls and compare the same rendered frames before claiming the quality is unchanged.
- Do not add timing allowances to work around keyboard geometry; prove portrait and landscape input.
- Keep project validation before mutating the working project; retain legacy import handling.
- Use synthetic landmark cases and browser performance proxies as separate evidence from real device inference and acoustic latency.

## Risks / Trade-offs

Headless WebKit and SwiftShader are not iPhone, Mac GPU or camera acceptance. This release does not migrate origin-local browser data to another host automatically.
