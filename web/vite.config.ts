/// <reference types="vitest" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

const XR_EMULATE_STUB = path.resolve(__dirname, 'src/shims/xr-emulate-prod-stub.ts');

/**
 * `@pmndrs/xr` dynamically imports `./emulate.js`, which pulls IWER + every
 * @iwer/sem preset (multi‑MiB). Rollup keeps that graph even when our app
 * passes `emulate: false`. Redirect the module to a no-op stub in production
 * builds only; `npm run dev` still resolves the real file.
 */
function prodXrEmulateStub(): Plugin {
  return {
    name: 'lamna-prod-xr-emulate-stub',
    enforce: 'pre',
    resolveId(source, importer) {
      const imp = (importer ?? '').replace(/\\/g, '/');
      if (source === './emulate.js' && imp.includes('@pmndrs/xr/dist/store')) {
        return XR_EMULATE_STUB;
      }
      const n = source.replace(/\\/g, '/');
      if (n.includes('@pmndrs/xr') && /\/emulate\.js$/.test(n)) return XR_EMULATE_STUB;
      return null;
    },
  };
}

/**
 * Split heavy vendors + monorepo packages so the design route chunk stays
 * smaller and HTTP caches win per library.
 */
function manualVendorChunk(id: string): string | undefined {
  const n = id.replace(/\\/g, '/');

  if (n.includes('/packages/parametric/')) return 'lamna-parametric';
  if (n.includes('/packages/types/')) return 'lamna-types';
  if (n.includes('/packages/dwg/')) return 'lamna-dwg';

  if (!n.includes('node_modules')) return undefined;

  if (n.includes('postprocessing')) return 'postprocessing';
  if (n.includes('@react-three')) return 'r3f';
  if (n.includes('/three/') && !n.includes('@react-three')) return 'three';

  if (n.includes('konva') || n.includes('react-konva')) return 'konva';

  if (n.includes('html2canvas')) return 'html2canvas';
  if (n.includes('jspdf')) return 'jspdf';
  if (n.includes('pdf-lib')) return 'pdf-lib';
  if (n.includes('node_modules/qrcode')) return 'qrcode';

  if (n.includes('@tanstack') || n.includes('axios')) return 'data';

  if (n.includes('node_modules/react-router')) return 'router';
  if (n.includes('node_modules/react-dom')) return 'react';
  if (n.includes('node_modules/react/')) return 'react';

  return undefined;
}

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    ...(mode === 'production' ? [prodXrEmulateStub()] : []),
  ],
  resolve: {
    dedupe: ['three'],
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@lamna/types': path.resolve(__dirname, '../packages/types/src/index.ts'),
      '@lamna/parametric': path.resolve(__dirname, '../packages/parametric/src/index.ts'),
    },
  },
  server: {
    port: 5173,
    host: true,
    proxy: {
      // Lamna Design API (this repo's Express server)
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      // Tracing / catalog uploads are served from Express `UPLOAD_DIR`, not Vite.
      '/uploads': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      // Live presence WebSocket
      '/ws': {
        target: 'ws://localhost:3000',
        ws: true,
        changeOrigin: true,
      },
      // LamnaPlus auth/CRM backend (mounted under /lamna-auth so it can sit on
      // any host:port without leaking that into the client bundle)
      '/lamna-auth': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/lamna-auth/, ''),
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq, req) => {
            // eslint-disable-next-line no-console
            console.log(
              `[lamna-auth] → ${req.method} ${proxyReq.protocol}//${proxyReq.getHeader('host')}${proxyReq.path}`
            );
          });
          proxy.on('proxyRes', (proxyRes, req) => {
            // eslint-disable-next-line no-console
            console.log(`[lamna-auth] ← ${proxyRes.statusCode} ${req.method} ${req.url}`);
          });
          proxy.on('error', (err, req) => {
            // eslint-disable-next-line no-console
            console.log(`[lamna-auth] !! ${req.method} ${req.url} → ${err.message}`);
          });
        },
      },
    },
  },
  build: {
    // Default Vite limit is 500 kB; `three` alone is ~750+ kB minified here.
    chunkSizeWarningLimit: 1024,
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: (id) => manualVendorChunk(id),
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
    server: {
      deps: {
        inline: ['three-mesh-bvh', 'three-bvh-csg'],
      },
    },
  },
}));
