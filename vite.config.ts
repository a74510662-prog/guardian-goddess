import { defineConfig } from 'vite';

// base 用相對路徑，部署到 GitHub Pages 子路徑也能正常載入素材
export default defineConfig({
  base: './',
  server: { host: true, port: 5180 },
  // cssTarget：保留舊式 @media (max-width: …) 寫法，較舊的 iPhone Safari 不認得 (width<=600px) 範圍語法
  build: { chunkSizeWarningLimit: 800, cssTarget: ['safari14', 'chrome90'] },
});
