import { createHash, randomBytes } from 'node:crypto';
import type { PgDatabase } from '@heist/server/pg/PgDatabase';

export interface SessionStore {
  /** Returns the raw token for the cookie; only its hash is stored. */
  create(userId: number): Promise<string>;
  userIdFor(token: string): Promise<number | undefined>;
  revoke(token: string): Promise<void>;
  revokeAllFor(userId: number): Promise<void>;
}

/**
 * Sessions on PostgreSQL: opaque random tokens. The DB keeps only SHA-256 of each token, so
 * a leaked database backup can't be used to hijack sessions.
 */
export class PgSessionStore implements SessionStore {
  constructor(
    private readonly db: PgDatabase,
    private readonly ttlMs = 12 * 60 * 60 * 1000,
    private readonly now: () => number = Date.now,
  ) {}

  async create(userId: number): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.db.query(
      'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
      [hash(token), userId, this.now() + this.ttlMs],
    );
    await this.db.query('DELETE FROM sessions WHERE expires_at <= $1', [this.now()]);
    return token;
  }

  async userIdFor(token: string): Promise<number | undefined> {
    const row = await this.db.one<{ user_id: string }>(
      'SELECT user_id FROM sessions WHERE token_hash = $1 AND expires_at > $2',
      [hash(token), this.now()],
    );
    return row ? Number(row.user_id) : undefined;
  }

  async revoke(token: string): Promise<void> {
    await this.db.query('DELETE FROM sessions WHERE token_hash = $1', [hash(token)]);
  }

  async revokeAllFor(userId: number): Promise<void> {
    await this.db.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
  }
}

function hash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
