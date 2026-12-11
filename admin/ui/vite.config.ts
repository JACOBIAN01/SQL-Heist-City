import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const apiTarget = `http://localhost:${process.env.ADMIN_API_PORT ?? 8081}`;

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  // Served under /admin, so it can share one address with the game page (one-container deploys).
  base: '/admin/',
  plugins: [
    react(),
    {
      // The UI links to /legal/… (served at the root in production); in dev they sit under the base.
      name: 'legal-at-root',
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url?.startsWith('/legal/')) req.url = `/admin${req.url}`;
          next();
        });
      },
    },
  ],
  server: {
    port: 5174,
    proxy: { '/api': apiTarget, '/health': apiTarget },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
