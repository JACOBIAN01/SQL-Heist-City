/** Which part of the game answers a path when every part shares one address. */
export type Part = 'game' | 'admin' | 'web';

// The same split as the Kubernetes ingress (deploy/k8s/base/ingress.yaml), plus the admin's own
// API and pages, which on Kubernetes have a host of their own.
const GAME_PREFIXES = ['/ws', '/at', '/class', '/lobby', '/client-error'];
const ADMIN_PREFIXES = ['/auth', '/api', '/admin'];

const under = (path: string, prefix: string) =>
  path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`);

export function partFor(url: string): Part {
  const path = url.split('?')[0] ?? '/';
  if (GAME_PREFIXES.some((p) => under(path, p))) return 'game';
  if (ADMIN_PREFIXES.some((p) => under(path, p))) return 'admin';
  return 'web';
}
