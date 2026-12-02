import { defineConfig } from 'vite';

// base 用相對路徑，部署到 GitHub Pages 子路徑也能正常載入素材
export default defineConfig({
  base: './',
  server: { host: true, port: 5180 },
  build: { chunkSizeWarningLimit: 800 },
});
