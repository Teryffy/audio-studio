import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type UserConfig } from 'vite';

/**
 * Audio Studio three-pass MV3 build:
 *   --mode pages       Popup, Full Studio (options), Offscreen AudioWorklet host
 *   --mode background  Service worker (ES module)
 *   --mode content     HUD feedback toast content script (classic IIFE)
 */
const rootDir = import.meta.dirname;
const srcDir = resolve(rootDir, 'src');
const outDir = resolve(rootDir, 'dist');

const common = {
  resolve: { alias: { '@': srcDir } },
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    outDir,
    target: 'chrome123',
    sourcemap: false,
    reportCompressedSize: false,
    chunkSizeWarningLimit: 1200,
  },
} satisfies UserConfig;

function pagesConfig(): UserConfig {
  return {
    ...common,
    root: srcDir,
    base: '/',
    publicDir: resolve(rootDir, 'public'),
    plugins: [react()],
    build: {
      ...common.build,
      emptyOutDir: true,
      modulePreload: { polyfill: false },
      rolldownOptions: {
        input: {
          popup: resolve(srcDir, 'popup/index.html'),
          options: resolve(srcDir, 'options/index.html'),
          offscreen: resolve(srcDir, 'offscreen/index.html'),
        },
      },
    },
  };
}

function scriptConfig(entry: string, fileName: string, format: 'es' | 'iife'): UserConfig {
  return {
    ...common,
    publicDir: false,
    build: {
      ...common.build,
      emptyOutDir: false,
      copyPublicDir: false,
      lib: {
        entry: resolve(srcDir, entry),
        formats: [format],
        name: 'AudioStudio',
        fileName: () => fileName,
      },
    },
  };
}

export default defineConfig(({ mode }) => {
  switch (mode) {
    case 'background':
      return scriptConfig('background/index.ts', 'background.js', 'es');
    case 'content':
      return scriptConfig('content/index.ts', 'content.js', 'iife');
    default:
      return pagesConfig();
  }
});
