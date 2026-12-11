import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const r = (p) => fileURLToPath(new URL(p, import.meta.url));
const PRETTY = { '/classroom': '/classroom.html', '/admin': '/admin.html', '/profile': '/profile.html' };

export default defineConfig({
  plugins: [
    {
      // Mirror the production server's clean URLs while using the Vite dev server.
      name: 'training-mates-pretty-urls',
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          const [p, q] = req.url.split('?');
          if (PRETTY[p]) req.url = PRETTY[p] + (q ? `?${q}` : '');
          next();
        });
      },
    },
  ],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': 'http://localhost:8080',
      '/ws': { target: 'ws://localhost:8080', ws: true },
    },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: {
        index: r('./index.html'),
        classroom: r('./classroom.html'),
        profile: r('./profile.html'),
        admin: r('./admin.html'),
      },
    },
  },
});
