import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { installGracefulShutdown } from '../lifecycle/GracefulShutdown';
import { installCrashLogging, log } from '../log';
import { loadStaticSite } from './StaticSite';

// Entry point of the image's `web` role: the game page's files (client/dist) on PORT (Phase 38).
installCrashLogging();

const port = Number(process.env.PORT ?? 8080);
const root =
  process.env.WEB_ROOT ?? fileURLToPath(new URL('../../../client/dist', import.meta.url));
const site = await loadStaticSite(root);
const server = createServer((req, res) => site.handle(req, res));
server.listen(port, () => log.info('web listening', { port, files: site.files }));

installGracefulShutdown(
  () => [
    {
      name: 'http',
      run: () =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
          server.closeIdleConnections();
        }),
    },
  ],
  { log },
);
