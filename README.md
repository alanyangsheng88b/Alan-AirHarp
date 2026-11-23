# Alan AirHarp V1.0 — Interactive AI Light-String Instrument

A browser-based instrument: 8 default luminous strings, up to 16 strings, continuous swept-fingertip collision, GPU particles, Two modes (AirHarp and Air-Synth), five original Air-Synth sound engines, effects, backing tracks, and video/audio recording.

Source repository is **private**. A deployed preview URL is a separate public resource unless you configure Cloudflare Access.

## Local requirements

Node.js >=22.12, recent macOS Chrome / Safari or iPhone Safari. Camera and audio require HTTPS or localhost. The camera image is processed only in the browser; the MediaPipe model and wasm are currently loaded from upstream CDNs.

~~~bash
npm install
npm test
npm run build
npm run dev
~~~

## Controls

1. Click **开始演奏** to unlock Web Audio and request camera permission.
2. In AirHarp mode, sweep an index fingertip across a string for a note. Thumb + index pinch and pull to create a new string; release to fix it. You can also choose 拉弦 and drag with mouse/touch.
3. Choose 移动 to drag a string, 删除 to tap a string and remove it, or 重置八弦 to restore eight strings.
4. Switch to Air-Synth mode for continuous pitch (right hand) / filter (left hand) using upstream gesture mapping.
5. All audio engines can be auditioned with 试听. Reverb / Delay / Chorus are separate parallel sends.

Camera denied? Mouse/touch modes still work. The virtual collision plane is screen space, not true 3D hand depth.

## Upstream & license

Based on Air-Synth 1.9.0 by Flavia Gaglio: https://github.com/flaviagaglio/air-synth

Copyright and MIT license preserved: [LICENSE](LICENSE), [UPSTREAM.md](UPSTREAM.md), [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Cloudflare Pages

Project suggestion: alan-airharp

- GitHub repository: alanyangsheng88b/Alan-AirHarp (private)
- Production branch: main (unmodified)
- Preview branch: feature/airharp-v1
- Build command: npm run build
- Output directory: dist
- Environment: NODE_VERSION=22

Use Cloudflare Pages' official GitHub integration (grant access to the private repo), then preview the branch. Do not embed account tokens in the client source. Configure Cloudflare Access if the preview must be private.

## Validation limits

The project includes nine collision algorithm tests; these must actually be executed in CI. Real media playback, peak/RMS measurements for all five engines, audio latency and iOS Safari validation require an instrumented real browser/device and have NOT been asserted just by source compilation. Recording support depends on MediaRecorder MIME availability.

The current package-lock.json comes from upstream. Run npm install after adding Three.js to refresh the lockfile, commit the updated lockfile before enabling strict npm ci.
