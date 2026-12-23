import { viteSingleFile } from 'vite-plugin-singlefile';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  base: './',
  build: { outDir: mode === 'offline' ? 'dist-offline' : 'dist', assetsInlineLimit: mode === 'offline' ? 1e8 : 4096, copyPublicDir: mode !== 'offline' },
  plugins: mode === 'offline' ? [viteSingleFile()] : [],
  test: { include: ['tests/**/*.test.ts'] },
}));
