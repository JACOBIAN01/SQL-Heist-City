/** Google sign-in for players as the admin API shows it: never the client secret. */
export interface GoogleSignInView {
  /** `environment`: fixed by GOOGLE_CLIENT_ID/SECRET; `settings`: saved by an admin; `none`: off. */
  readonly source: 'environment' | 'settings' | 'none';
  readonly clientId: string;
  readonly secretSet: boolean;
  /** The address to register as an authorised redirect URI in the Google console. */
  readonly redirectUri: string;
}

/** A change from the settings page; an empty client id switches Google sign-in off. */
export interface GoogleSignInChange {
  readonly clientId: string;
  /** Left out keeps the secret already saved. */
  readonly clientSecret?: string;
}
