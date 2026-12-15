import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AdminUser } from '@heist/shared';
import { api } from '../api/client';
import { meQueryKey } from '../auth/useMe';
import { ErrorMessage } from '../components/ErrorMessage';
import { BrandMark } from '../layout/Shell';
import { ThemeToggle } from '../theme/ThemeToggle';

export function LoginPage() {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { user } = await api<{ user: AdminUser }>('/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      queryClient.setQueryData(meQueryKey, user);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <div className="login-theme">
        <ThemeToggle />
      </div>
      <aside className="login-art" aria-hidden="true">
        <BrandMark />
        <h2>Every vault opens with a query.</h2>
        <p>The console for the teachers and administrators of SQL Heist City.</p>
      </aside>
      <div className="login-side">
        <form className="card login-card" onSubmit={submit}>
          <div className="stack tight">
            <h1>Sign in</h1>
            <p className="muted">SQL Heist City, Newton School of Technology</p>
          </div>
          <label>
            Email
            <input
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label>
            Password
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          <ErrorMessage error={error} />
          <button type="submit" className="primary" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
