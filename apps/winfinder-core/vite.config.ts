import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
    fs: {
      allow: [path.resolve(__dirname, '../..')],
    },
  },
  resolve: {
    alias: {
      '@winfinder/shared-types': path.resolve(__dirname, '../../packages/shared-types/src/index.ts'),
      '@winfinder/theme-sdk': path.resolve(__dirname, '../../packages/theme-sdk/src/index.ts'),
      '@winfinder/plugin-sdk': path.resolve(__dirname, '../../packages/plugin-sdk/src/index.ts'),
      '@themes': path.resolve(__dirname, '../../themes'),
      '@plugins': path.resolve(__dirname, '../../plugins'),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
  },
});
