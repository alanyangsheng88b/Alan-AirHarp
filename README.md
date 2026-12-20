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


## V1.2 development preview — NOT production-certified

Branch: `feature/airharp-v1.2` (original `feature/airharp-v1` and `main` remain unchanged).

### Playing and editing

- Click **开始演奏** once to unlock Web Audio. Camera access is optional; pointer and touch still work without permission.
- In **AIRHARP**, press **拉弦**, drag across the stage, then *release* to create a persistent string. With a camera, pinch one or both hands, place the endpoints, then open your fingers to commit. A sustained camera tracking dropout cancels a draft rather than creating an accidental string.
- In **演奏**, sweep a fingertip *across* strings; stationary or proximity-only movement does not pluck. Tap a string to select it and reveal independent MIDI pitch, volume, hue, decay and lock controls in the sound panel.
- **移动** drags the string body or an endpoint when near A/B; locked strings cannot move. **删除**, **复制琴弦**, **撤销**, **重做**, **清空**, **重置八弦** are undoable actions. The maximum is 16 strings.
- Scale changes and the **吸附音阶** button modify pitch data, never the visible geometry. **和弦** creates multi-note voicings on manual strikes; automatic arpeggiation uses Tone.Transport's audio-clock schedule independently from Three.js animation frames. The manual string playing remains available with automatic arpeggiation active.
- Expand **系统诊断** to see camera authorization, MediaPipe, two-hand status, gesture state, FPS, inference time, AudioContext state, engine, Peak/RMS and last error.
- For iPhone Safari, returning from the background may require pressing **点击恢复声音**. Real iPhone device acceptance is distinct from Chromium CI.

### Verification, evidence and limitations

- `npm ci && npm test && npm run build` checks model regression, types and production bundle.
- GitHub Actions has distinct `unit-and-build` and `chromium-browser` jobs. The browser script requires *positive* Peak and RMS from **all five** engines and checks pointer creation, undo and redo. Screenshots and `screenshots/browser-report.json` are uploaded as GitHub Actions artifacts.
- Chromium CI uses a **synthetic camera** and is **not proof** of two actual hands, Safari permissions, interruption recovery, device performance, or 20-minute stability. These require physical tests on Mac Chrome, Mac Safari and iPhone Safari.
- No promise of <30 FPS or <60 FPS rendering on particular devices without measurement. Camera interaction is a screen-space virtual plane; it does not infer physical depth.
- This project retains the upstream Air-Synth author and MIT attribution in `LICENSE`, `UPSTREAM.md` and `THIRD-PARTY-NOTICES.md`.

### Deploy

The existing Cloudflare Pages production route must stay pinned to the V1.0 production branch. Use a Cloudflare Git-integration **branch preview** for `feature/airharp-v1.2` with Node.js 22, build command `npm ci && npm run build`, and output directory `dist`. Do not treat a guessed branch URL as deployed until the Cloudflare deployment has been confirmed.

## V1.36 · 专业音乐工作室
从 V1.35 的完整功能继续开发。使用 `/?studio=piano` 直接进入钢琴，原站点首页继续打开光弦。详见[版本说明与验收边界](docs/v1.36-music-workstation.md)。

## V1.37 · AI 智能音乐工作室

在同一个钢琴工作台选择手势、电脑键盘或触屏。打开手势后可在画面中对齐琴键，再采集稳定的静止姿势。摄像头关闭不影响键盘和触屏。乐谱工具支持分手、分段移调和节奏对齐，可撤销，不覆盖原文件和录音。参阅 [V1.37 更新及实测报告](docs/v1.37-ai-music-studio.md)。

## V1.43 · 钢琴手部重建
[截图问题、建模修复及触键验收](docs/v1.43-hand-anatomy.md)。在钢琴工作室点「示范」与「手部特写」，也可直接触摸琴键。

## V1.42 · 钢琴双手精修

[模型、触键与近景验证](docs/v1.42-piano-hands.md)。在 3D 钢琴舞台点「手部特写」。

## V1.40 · 五大工作室界面升级

[界面迁移、操作路径与验收说明](docs/v1.40-studio-ui.md)。使用顶部「查找功能」或 Command+K / Ctrl+K 直达现有工具；试弹不要求打开摄像头。

## V1.39 Pro · 五大工作室深度优化

[架构、工程迁移与验收报告](docs/v1.39-pro.md)。

## V1.38 · 五大智能音乐工作室

一个工作台，五个入口：手势演奏、钢琴演奏、音乐节拍、声音实验室、视觉工作室。保留原有实时舞台、工程和音色导入；摄像头仍需主动启用。见 [架构、迁移与验收](docs/v1.38-five-studios.md)。

## V1.44 · 视觉实验室精修

[真实三维模型、画质及回归对照](docs/v1.44-visual-fidelity.md)。在视觉工作室的场景菜单选择「晶体爆裂」「机械核心」或「频谱城市」，再点「试听节拍」。

## V1.45 · 音乐节拍互动

[跟着听第一拍、直接点格子，以及节拍画面的验收](docs/v1.45-rhythm-playground.md)。选择「音乐节拍」，不需要先读编曲说明。
