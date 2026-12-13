import {
  Agent,
  createServer,
  request,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import { connect, type Socket } from 'node:net';
import { partFor, type Part } from './routes';

export interface OneAddressProxyOptions {
  /** Loopback ports of the parts that run as their own processes. */
  readonly ports: Readonly<Record<Exclude<Part, 'web'>, number>>;
  /** Serves the game page's files in this process. */
  readonly web: (req: IncomingMessage, res: ServerResponse) => void;
  /** Answers /health: ready once every part answers its own. */
  readonly health: () => Promise<boolean>;
}

/** A name on this computer, or a bare IP address: the hosts that are used over plain http. */
const LOCAL_HOST = /^(localhost|.*\.localhost|\d+(\.\d+){3}|\[[0-9a-f:.]+\])(:\d+)?$/i;

/**
 * The scheme the visitor used. On a public name it is always https, whatever the proxies in front
 * say: the page only works over https there, and a platform whose CDN ends https and passes the
 * request on as http would otherwise give Google an http redirect address, which it refuses.
 */
export function visitorScheme(
  host: string | undefined,
  forwarded: string | undefined,
  encrypted: boolean,
): string {
  if (host && !LOCAL_HOST.test(host)) return 'https';
  return forwarded ?? (encrypted ? 'https' : 'http');
}

/** The headers a part sees: the original Host stays, so same-origin checks and redirects work. */
function forwardedHeaders(req: IncomingMessage): IncomingHttpHeaders {
  const socket = req.socket as Socket & { encrypted?: boolean };
  return {
    ...req.headers,
    'x-forwarded-for': req.headers['x-forwarded-for'] ?? socket.remoteAddress ?? '',
    'x-forwarded-proto': visitorScheme(
      req.headers.host,
      req.headers['x-forwarded-proto']?.toString(),
      socket.encrypted === true,
    ),
  };
}

/**
 * One address for the whole game (the image started with no argument): HTTP and WebSockets go to
 * the game server or the admin by path, as the ingress would send them, and everything else is
 * the game page, served here.
 *
 * Why: a platform that runs one container on one port cannot have an ingress; this stands in for
 * it, so the game, admin and page code stay exactly as they run on Kubernetes.
 */
export function createOneAddressProxy(options: OneAddressProxyOptions): Server {
  const agent = new Agent({ keepAlive: true });
  const server = createServer((req, res) => {
    if (req.url === '/health' || req.url === '/healthz') {
      void options.health().then(
        (ok) =>
          res
            .writeHead(ok ? 200 : 503, { 'content-type': 'application/json' })
            .end(JSON.stringify({ status: ok ? 'ok' : 'starting', service: 'all-in-one' })),
        () => res.writeHead(503).end(),
      );
      return;
    }
    const part = partFor(req.url ?? '/');
    if (part === 'web') return options.web(req, res);
    const upstream = request(
      {
        host: '127.0.0.1',
        port: options.ports[part],
        method: req.method,
        path: req.url,
        headers: forwardedHeaders(req),
        agent,
      },
      (answer) => {
        res.writeHead(answer.statusCode ?? 502, answer.rawHeaders);
        answer.pipe(res);
      },
    );
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' });
      res.end('The game is starting; try again in a moment.');
    });
    req.pipe(upstream);
  });

  server.on('upgrade', (req: IncomingMessage, client: Socket, head: Buffer) => {
    const part = partFor(req.url ?? '/');
    if (part === 'web') return void client.destroy();
    const upstream = connect(options.ports[part], '127.0.0.1', () => {
      const headers = forwardedHeaders(req);
      const lines = [`${req.method} ${req.url} HTTP/1.1`];
      for (const [name, value] of Object.entries(headers)) {
        for (const v of Array.isArray(value) ? value : [value])
          if (v !== undefined) lines.push(`${name}: ${v}`);
      }
      upstream.write(`${lines.join('\r\n')}\r\n\r\n`);
      if (head.length > 0) upstream.write(head);
      upstream.pipe(client);
      client.pipe(upstream);
    });
    const close = () => {
      upstream.destroy();
      client.destroy();
    };
    upstream.on('error', close);
    client.on('error', close);
    upstream.on('close', close);
    client.on('close', close);
  });
  server.on('close', () => agent.destroy());
  return server;
}
