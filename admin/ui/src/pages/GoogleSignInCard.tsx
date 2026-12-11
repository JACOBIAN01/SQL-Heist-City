import { useEffect, useState } from 'react';
import { useGoogleSignIn, useSaveGoogleSignIn } from '../api/config';
import { ErrorMessage } from '../components/ErrorMessage';

/**
 * Google sign-in for students: the OAuth client an admin pastes in when the server cannot be given
 * settings (a one-container deploy). The secret is write-only: once saved it is never shown again.
 */
export function GoogleSignInCard() {
  const current = useGoogleSignIn();
  const save = useSaveGoogleSignIn();
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  useEffect(() => {
    if (current.data) setClientId(current.data.clientId);
  }, [current.data]);

  if (!current.data) return <ErrorMessage error={current.error} />;
  const view = current.data;
  const fixed = view.source === 'environment';
  return (
    <div className="card stack">
      <h2>Google sign-in for students</h2>
      <p className="muted">
        Students sign in with Google. Create an OAuth client of type “Web application” in the Google
        Cloud console, add the redirect URI below to its authorised redirect URIs, then paste its
        client ID and secret here. The secret is stored on the server and never shown again.
      </p>
      <label>
        Authorised redirect URI
        <input aria-label="Redirect URI" readOnly value={view.redirectUri} />
      </label>
      {fixed ? (
        <p className="notice">
          Set on the server (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET): client {view.clientId}.
        </p>
      ) : (
        <>
          <p className="muted">
            {view.source === 'settings'
              ? 'On: students can sign in with Google.'
              : 'Off: students cannot sign in until a client is saved.'}
          </p>
          <label>
            Client ID
            <input
              aria-label="Google client ID"
              value={clientId}
              placeholder="…apps.googleusercontent.com"
              onChange={(e) => setClientId(e.target.value)}
            />
          </label>
          <label>
            Client secret
            <input
              aria-label="Google client secret"
              type="password"
              autoComplete="off"
              value={clientSecret}
              placeholder={view.secretSet ? 'Saved (leave empty to keep it)' : ''}
              onChange={(e) => setClientSecret(e.target.value)}
            />
          </label>
          <ErrorMessage error={save.error} />
          <div className="row">
            {view.source === 'settings' && (
              <button
                disabled={save.isPending}
                onClick={() => {
                  save.mutate({ clientId: '' });
                  setClientSecret('');
                }}
              >
                Turn off
              </button>
            )}
            <span className="spacer" />
            {save.isSuccess && <span className="notice">Saved ✓</span>}
            <button
              className="primary"
              disabled={save.isPending || clientId.trim() === ''}
              onClick={() => {
                save.mutate({
                  clientId: clientId.trim(),
                  ...(clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}),
                });
                setClientSecret('');
              }}
            >
              Save Google sign-in
            </button>
          </div>
        </>
      )}
    </div>
  );
}
