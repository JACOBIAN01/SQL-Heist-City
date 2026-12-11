import type { Request } from 'express';
import type { JWTVerifyGetKey } from 'jose';
import { z } from 'zod';
import type { SettingsStore } from '@heist/server/config/SettingsStore';
import type { AdminEventBus } from '../events/AdminEvents';
import { HttpError } from '../http/errors';
import type { AdminUser, GoogleSignInView } from '@heist/shared';
import { GoogleOidc, type OidcConfig } from './GoogleOidc';

export const GOOGLE_SIGN_IN_KEY = 'players.googleSignIn';
export const GOOGLE_CALLBACK_PATH = '/auth/google/callback';

interface GoogleClientCredentials {
  readonly clientId: string;
  readonly clientSecret: string;
}

const storedSchema = z.object({
  clientId: z.string().trim().min(1).max(300),
  clientSecret: z.string().trim().min(1).max(300),
});

const saveSchema = z.object({
  clientId: z.string().trim().max(300),
  /** Left out (or empty) keeps the secret already saved; it is never sent back. */
  clientSecret: z.string().trim().max(300).optional(),
});

export interface GoogleSignInDeps {
  readonly settings: SettingsStore;
  readonly events: AdminEventBus;
  /** Google's signing keys (a remote JWKS in production). */
  readonly keys: JWTVerifyGetKey;
  /** GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET: when set they win and the admin cannot change them. */
  readonly fromEnvironment?: GoogleClientCredentials;
  /** GOOGLE_REDIRECT_URI; without it the callback is on the host the sign-in came to. */
  readonly redirectUri?: string;
  /** Tests point the client at a pretend Google. */
  readonly oidcOverrides?: Partial<OidcConfig>;
}

/**
 * Which Google client signs players in right now.
 *
 * Why: Strategy for where the credentials come from. The sign-in routes only ask for "the client
 * for this request"; whether it was fixed by the environment (Kubernetes) or saved later on the
 * admin's settings page (a one-container deploy that cannot be given settings) stays in here.
 */
export class GoogleSignIn {
  private cached: { key: string; client: GoogleOidc } | undefined;

  constructor(private readonly deps: GoogleSignInDeps) {}

  /** The redirect URI for a sign-in that arrived as `req`. */
  redirectUriFor(req: Request): string {
    return this.deps.redirectUri ?? `${req.protocol}://${req.get('host')}${GOOGLE_CALLBACK_PATH}`;
  }

  /** The client for this request, or undefined while Google sign-in is not set up. */
  async clientFor(req: Request): Promise<GoogleOidc | undefined> {
    const credentials = this.deps.fromEnvironment ?? (await this.stored());
    if (!credentials) return undefined;
    const redirectUri = this.redirectUriFor(req);
    const key = [credentials.clientId, credentials.clientSecret, redirectUri].join('\n');
    if (this.cached?.key !== key) {
      this.cached = {
        key,
        client: new GoogleOidc({
          ...credentials,
          redirectUri,
          keys: this.deps.keys,
          ...this.deps.oidcOverrides,
        }),
      };
    }
    return this.cached.client;
  }

  async view(req: Request): Promise<GoogleSignInView> {
    const redirectUri = this.redirectUriFor(req);
    if (this.deps.fromEnvironment)
      return {
        source: 'environment',
        clientId: this.deps.fromEnvironment.clientId,
        secretSet: true,
        redirectUri,
      };
    const stored = await this.stored();
    return stored
      ? { source: 'settings', clientId: stored.clientId, secretSet: true, redirectUri }
      : { source: 'none', clientId: '', secretSet: false, redirectUri };
  }

  /**
   * Saves the client. An empty client id switches Google sign-in off. The secret is write-only:
   * it is kept when not sent, and the audit trail records only that it changed.
   */
  async save(input: unknown, actor: AdminUser, req: Request): Promise<GoogleSignInView> {
    if (this.deps.fromEnvironment)
      throw new HttpError(
        409,
        'set_by_environment',
        'Google sign-in is set by GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET on the server',
      );
    const parsed = saveSchema.safeParse(input);
    if (!parsed.success)
      throw new HttpError(
        400,
        'validation_failed',
        'Send a client id and, the first time, a secret',
      );
    const before = await this.stored();
    const { clientId } = parsed.data;
    const clientSecret = parsed.data.clientSecret || before?.clientSecret || '';
    if (clientId === '') {
      await this.deps.settings.put(GOOGLE_SIGN_IN_KEY, null);
    } else {
      if (clientSecret === '')
        throw new HttpError(400, 'validation_failed', 'Paste the client secret too');
      await this.deps.settings.put(GOOGLE_SIGN_IN_KEY, { clientId, clientSecret });
    }
    this.deps.events.publish({
      type: 'settings_changed',
      key: GOOGLE_SIGN_IN_KEY,
      actor: { id: actor.id, email: actor.email },
      before: { clientId: before?.clientId ?? '', secretSet: !!before },
      after: {
        clientId,
        secretSet: clientId !== '',
        secretChanged: clientId !== '' && clientSecret !== before?.clientSecret,
      },
    });
    return this.view(req);
  }

  private async stored(): Promise<GoogleClientCredentials | undefined> {
    const parsed = storedSchema.safeParse(await this.deps.settings.get(GOOGLE_SIGN_IN_KEY));
    return parsed.success ? parsed.data : undefined;
  }
}
