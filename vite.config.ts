import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const PHASER_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/phaser/3.90.0/phaser.min.js';

export default defineConfig(({ mode }) => {
  const artifact = mode === 'artifact';
  return {
    base: './',
    resolve: artifact
      ? { alias: { phaser: fileURLToPath(new URL('./src/phaser-global.ts', import.meta.url)) } }
      : {},
    build: { outDir: artifact ? 'dist-artifact' : 'dist', chunkSizeWarningLimit: 2000 },
    plugins: artifact
      ? [{
          name: 'phaser-cdn',
          transformIndexHtml: (html: string) =>
            html.replace('<script type="module"', `<script src="${PHASER_CDN}"></script>\n    <script type="module"`),
        }]
      : [],
    test: { include: ['tests/**/*.test.ts'] },
  };
});
