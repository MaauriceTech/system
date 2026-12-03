/// <reference types="vitest" />
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { buildContentSecurityPolicy } from './src/security/contentSecurityPolicy';
import { DEFAULT_API_BASE_URL } from './src/services/apiBaseUrl';

/** Adds the Content Security Policy to index.html in production builds only (the dev server
 *  relies on inline scripts for hot reload). See src/security/contentSecurityPolicy.ts. */
function contentSecurityPolicy(apiBaseUrl: string): Plugin {
  return {
    name: 'nec-content-security-policy',
    apply: 'build',
    transformIndexHtml() {
      return [
        {
          tag: 'meta',
          attrs: {
            'http-equiv': 'Content-Security-Policy',
            content: buildContentSecurityPolicy(apiBaseUrl),
          },
          injectTo: 'head-prepend',
        },
      ];
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    contentSecurityPolicy(
      loadEnv(mode, process.cwd(), '').VITE_API_BASE_URL || DEFAULT_API_BASE_URL,
    ),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    css: true,
  },
}));
