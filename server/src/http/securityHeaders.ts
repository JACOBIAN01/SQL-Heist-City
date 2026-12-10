import type { ServerResponse } from 'node:http';

/**
 * Sent on every response of the game server and the admin, whatever proxy is in front: Caddy
 * added them before, but an ingress controller does not, so the services carry them
 * themselves. HSTS stays with whoever ends TLS (Caddy, the ingress).
 */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
};

export function setSecurityHeaders(res: Pick<ServerResponse, 'setHeader'>): void {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
}
