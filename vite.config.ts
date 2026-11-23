import { defineConfig } from 'vite';

// Served from https://flaviagaglio.github.io/air-synth/ (a GitHub Pages
// project site, not a user/org root site), so every built asset URL needs
// the /air-synth/ prefix — without this, absolute-path assets 404 in prod
// while looking fine in local dev (which serves from /).
export default defineConfig({
  base: '/air-synth/',
});
