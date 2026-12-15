import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { AdminUser } from '@heist/shared';
import { api } from '../api/client';
import { useBriefs } from '../api/analytics';
import { meQueryKey } from '../auth/useMe';
import { useThemeChoice, type ThemeChoice } from '../theme/theme';

interface NavItem {
  readonly to: string;
  readonly label: string;
  readonly end?: boolean;
  readonly adminOnly?: boolean;
}

/**
 * The console's places (Phase 50.1): five for a teacher, six for an admin. Everything else is a
 * tab inside one of them, so the bar never grows with the features.
 */
export const NAV: readonly NavItem[] = [
  { to: '/', label: 'Home', end: true },
  { to: '/classes', label: 'Classes' },
  { to: '/questions', label: 'Questions' },
  { to: '/briefs', label: 'Marking' },
  { to: '/library', label: 'Library' },
  { to: '/school', label: 'School', adminOnly: true },
];

export function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 26 26">
        <path fill="#fff" d="M1 26V15h4v-4h3v4h2V7h6v6h2V4h3v7h2v4h2v11z" opacity="0.95" />
        <path fill="#f5a524" d="M12 10h2v2h-2zM20 8h1v1h-1z" />
      </svg>
    </span>
  );
}

function initials(email: string): string {
  const name = email.split('@')[0] ?? '';
  const parts = name.split(/[._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? parts[0]?.[1] ?? '')).toUpperCase() || '?';
}

const THEMES: readonly { readonly value: ThemeChoice; readonly label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'Auto' },
];

/** Who is signed in, the theme, the policies and signing out: one menu behind the avatar. */
function AccountMenu({ user, onSignOut }: { user: AdminUser; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useThemeChoice();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div className="account" ref={box}>
      <button
        type="button"
        className="avatar"
        aria-label="Account"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="account-menu"
        onClick={() => setOpen((v) => !v)}
      >
        {initials(user.email)}
      </button>
      <div className="menu-panel" id="account-menu" hidden={!open}>
        <div className="menu-who">
          <strong title={user.email}>{user.email}</strong>
          <span className="muted">{user.role === 'admin' ? 'Administrator' : 'Teacher'}</span>
        </div>
        <div className="menu-row">
          <span>Theme</span>
          <span className="segmented" role="group" aria-label="Theme">
            {THEMES.map((t) => (
              <button
                key={t.value}
                type="button"
                aria-pressed={theme === t.value}
                onClick={() => setTheme(t.value)}
              >
                {t.label}
              </button>
            ))}
          </span>
        </div>
        <a className="menu-row" href="/legal/privacy.html">
          Privacy policy
        </a>
        <button type="button" className="menu-row" onClick={onSignOut}>
          Sign out
        </button>
      </div>
    </div>
  );
}

/** The number of briefs waiting, beside Marking: the one count worth a teacher's glance. */
function WaitingCount() {
  const briefs = useBriefs('unmarked');
  const n = briefs.data?.briefs.length ?? 0;
  if (n === 0) return null;
  return (
    <span className="count" aria-label={`${n} waiting`}>
      {n > 99 ? '99+' : n}
    </span>
  );
}

export function Shell({ user }: { user: AdminUser }) {
  const queryClient = useQueryClient();
  const isAdmin = user.role === 'admin';
  const location = useLocation();
  // On a narrow screen the places fold behind a menu button; picking one closes it.
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [location.pathname]);

  async function logout() {
    await api('/auth/logout', { method: 'POST' });
    queryClient.setQueryData(meQueryKey, null);
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== meQueryKey[0] });
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink to="/" className="brand" aria-label="SQL Heist City, home">
            <BrandMark />
            <span className="brand-text">
              <span className="brand-name">SQL Heist City</span>
              <span className="brand-sub">Newton School of Technology</span>
            </span>
          </NavLink>
          <nav className="primary-nav" id="primary-nav" aria-label="Main" data-open={open}>
            {NAV.filter((item) => isAdmin || !item.adminOnly).map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end ?? false}>
                {item.label}
                {item.to === '/briefs' && <WaitingCount />}
              </NavLink>
            ))}
          </nav>
          <div className="topbar-end">
            <span className="role-pill">{isAdmin ? 'Admin' : 'Teacher'}</span>
            <AccountMenu user={user} onSignOut={() => void logout()} />
            <button
              type="button"
              className="menu-button"
              aria-label="Menu"
              aria-controls="primary-nav"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
            >
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                <path d="M2 4h14M2 9h14M2 14h14" stroke="currentColor" strokeWidth="1.8" />
              </svg>
            </button>
          </div>
        </div>
      </header>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
