import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    include: [
      'packages/*/src/**/*.test.{ts,tsx}',
      'apps/winfinder-core/src/**/*.test.{ts,tsx}',
      'themes/*/src/**/*.test.{ts,tsx}',
      'plugins/*/src/**/*.test.{ts,tsx}',
    ],
    setupFiles: ['apps/winfinder-core/src/test/setup.ts'],
  },
  resolve: {
    alias: {
      '@winfinder/shared-types': path.resolve(__dirname, 'packages/shared-types/src/index.ts'),
      '@winfinder/theme-sdk': path.resolve(__dirname, 'packages/theme-sdk/src/index.ts'),
      '@winfinder/plugin-sdk': path.resolve(__dirname, 'packages/plugin-sdk/src/index.ts'),
    },
  },
});
