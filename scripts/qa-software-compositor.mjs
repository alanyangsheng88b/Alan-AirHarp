// The Linux CI runner has no hardware GPU. Keep real WebGL2 via SwiftShader
// but do not emulate GPU compositing / Canvas2D through that GPU as well.
// This profile is for browser tests only. It does not change the site, DPR,
// motion, page timing, pointer actionability, or any assertion / timeout.
export function softwareCompositor() {
  return {
    executablePath: process.env.CHROMIUM_PATH || undefined,
    headless: true,
    args: [
      '--disable-accelerated-2d-canvas',
      '--disable-gpu-compositing',
      '--use-gl=angle',
      '--use-angle=swiftshader-webgl',
      '--enable-unsafe-swiftshader',
    ],
  };
}
