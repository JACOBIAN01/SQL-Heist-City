import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startAdmin, TEST_PASSWORD } from '../testing/harness';
import { applyOwnerAccount } from './OwnerAccount';
import { ScryptPasswordHasher } from './PasswordHasher';

const EMAIL = 'owner@school.test';
const hasher = new ScryptPasswordHasher({ N: 1024, r: 8, p: 1, keylen: 32 });
const envFor = async (password: string) => ({
  ADMIN_EMAIL: EMAIL,
  ADMIN_PASSWORD_HASH: await hasher.hash(password),
});

let h: Awaited<ReturnType<typeof startAdmin>>;
beforeEach(async () => {
  h = await startAdmin();
});
afterEach(() => h.close());
const apply = (env: Record<string, string>) =>
  applyOwnerAccount(h.admin.auth, h.stores.settings, env);
const canSignIn = async (password: string) => (await h.admin.auth.login(EMAIL, password)).ok;

describe('applyOwnerAccount', () => {
  it('creates an admin who signs in with the password behind the hash', async () => {
    expect(await apply(await envFor('first-password'))).toBe(true);
    expect(await canSignIn('first-password')).toBe(true);
    expect(await h.admin.auth.listUsers()).toMatchObject([{ email: EMAIL, role: 'admin' }]);
  });

  it('takes over an existing account whose password was lost, and signs it out', async () => {
    await h.admin.auth.createUser(EMAIL, TEST_PASSWORD, 'admin');
    const before = await h.admin.auth.login(EMAIL, TEST_PASSWORD);
    await apply(await envFor('new-password'));
    expect(await canSignIn('new-password')).toBe(true);
    expect(await canSignIn(TEST_PASSWORD)).toBe(false);
    expect(before.ok && (await h.admin.auth.userForToken(before.token))).toBeUndefined();
  });

  it('leaves later changes alone on a restart, until there is a new hash', async () => {
    const env = await envFor('first-password');
    await apply(env);
    const user = await h.admin.auth.findUserByEmail(EMAIL);
    await h.admin.auth.updateUser(user?.id as number, { password: 'changed-in-ui' });
    expect(await apply(env)).toBe(false);
    expect(await canSignIn('changed-in-ui')).toBe(true);
    expect(await apply(await envFor('reset-password'))).toBe(true);
    expect(await canSignIn('reset-password')).toBe(true);
  });

  it('refuses something that is not a hash, and does nothing without one', async () => {
    await expect(
      apply({ ADMIN_EMAIL: EMAIL, ADMIN_PASSWORD_HASH: 'plain-password' }),
    ).rejects.toThrow('not a hash');
    expect(await apply({ ADMIN_EMAIL: EMAIL })).toBe(false);
    expect(await h.admin.auth.listUsers()).toHaveLength(0);
  });
});
