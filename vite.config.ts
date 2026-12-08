import { defineConfig } from 'vite';

const THREE_VERSION = '0.187.0';
const CDN = `https://cdn.jsdelivr.net/npm/three@${THREE_VERSION}`;

/**
 * `vite build --mode artifact` produces a bundle that contains only the game's own code;
 * Three.js is loaded from jsDelivr through an import map.
 */
export default defineConfig(({ mode }) => {
  const artifact = mode === 'artifact';
  return {
    base: './',
    build: {
      outDir: artifact ? 'dist-artifact' : 'dist',
      chunkSizeWarningLimit: 2000,
      rollupOptions: artifact ? { external: [/^three(\/.*)?$/] } : {},
    },
    plugins: artifact
      ? [{
          name: 'three-importmap',
          transformIndexHtml: (html: string) =>
            html.replace(
              '<script type="module"',
              `<script type="importmap">${JSON.stringify({ imports: { three: `${CDN}/build/three.module.js`, 'three/examples/jsm/': `${CDN}/examples/jsm/` } })}</script>\n    <script type="module"`,
            ),
        }]
      : [],
    test: { include: ['tests/**/*.test.ts'] },
  };
});
