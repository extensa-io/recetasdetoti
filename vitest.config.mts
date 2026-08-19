import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  // Required to transform .tsx: tsconfig sets `jsx: preserve` for Next, so
  // without this esbuild cannot parse component files and any test that imports
  // one fails at transform time.
  plugins: [react()],
  test: {
    globals: true,
    environment: 'happy-dom',
    setupFiles: ['./vitest.setup.ts'],
    include: ['tests/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    exclude: ['node_modules', '.next', 'dist'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      // Only measure coverage on business-logic source files
      include: [
        'src/lib/**/*.ts',
        'src/server/**/*.ts',
      ],
      exclude: [
        'node_modules/',
        '.next/',
        'dist/',
        'coverage/',
        '**/*.config.{js,ts}',
        '**/*.d.ts',
        // Exclude test files themselves
        '**/*.test.ts',
        '**/*.spec.ts',
        // Exclude Next.js pages, layouts, and pure-type files from threshold
        'src/app/**',
        'src/components/**',
        'src/types/**',
        // Auth config wires NextAuth — tested via integration, not unit
        'src/auth.ts',
        'src/auth.config.ts',
      ],
      thresholds: {
        statements: 80,
        branches: 75,
        functions: 80,
        lines: 80,
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@/lib': path.resolve(__dirname, './src/lib'),
      '@/types': path.resolve(__dirname, './src/types'),
      '@/server': path.resolve(__dirname, './src/server'),
      '@/app': path.resolve(__dirname, './src/app'),
    },
  },
});
