import { createHash } from 'node:crypto';
import type { SettingsStore } from '@heist/server/config/SettingsStore';
import type { AuthService } from './AuthService';

const APPLIED_KEY = 'auth.ownerAccountApplied';
/** The format ScryptPasswordHasher writes. */
const HASH = /^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/;

/**
 * The admin account from ADMIN_EMAIL + ADMIN_PASSWORD_HASH, for a deploy whose log nobody can read.
 *
 * Each email and hash pair is applied once, also to an account that already exists: a new hash
 * resets a lost password, while a restart leaves alone what was changed on the Users page since.
 */
export async function applyOwnerAccount(
  auth: AuthService,
  settings: SettingsStore,
  env: Readonly<Record<string, string | undefined>>,
): Promise<boolean> {
  const email = env.ADMIN_EMAIL?.trim().toLowerCase();
  const hash = env.ADMIN_PASSWORD_HASH?.trim();
  if (!email || !hash) return false;
  if (!HASH.test(hash))
    throw new Error('ADMIN_PASSWORD_HASH is not a hash made by `npm run admin:password`');
  const applied = createHash('sha256').update(`${email}\n${hash}`).digest('hex');
  if ((await settings.get(APPLIED_KEY)) === applied) return false;
  await auth.setAdminHash(email, hash);
  await settings.put(APPLIED_KEY, applied);
  return true;
}
