import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigationType } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { AdminUser } from '@heist/shared';
import { api } from '../api/client';
import { meQueryKey } from '../auth/useMe';
import { ThemeToggle } from '../theme/ThemeToggle';

interface NavItem {
  readonly to: string;
  readonly label: string;
  readonly adminOnly?: boolean;
}

/** The console's sections, grouped by the job a teacher or admin is doing (39.11). */
const NAV: readonly { readonly heading: string; readonly items: readonly NavItem[] }[] = [
  {
    heading: 'Teaching',
    items: [
      { to: '/classes', label: 'Classes' },
      { to: '/briefs', label: 'Briefs to mark' },
    ],
  },
  {
    heading: 'Content',
    items: [
      { to: '/questions', label: 'Questions' },
      { to: '/pools', label: 'Pools' },
      { to: '/heists', label: 'My heists' },
      { to: '/concepts', label: 'Concepts' },
      { to: '/import-export', label: 'Import / Export' },
    ],
  },
  {
    heading: 'System',
    items: [
      { to: '/settings', label: 'Settings' },
      { to: '/audit', label: 'Audit log', adminOnly: true },
      { to: '/users', label: 'Users', adminOnly: true },
    ],
  },
];

function Brand() {
  return (
    <>
      <span className="brand-mark" aria-hidden="true">
        SH
      </span>
      <span className="brand">
        <span className="brand-name">SQL Heist City</span>
        <span className="brand-sub">Admin console</span>
      </span>
    </>
  );
}

export function Shell({ user }: { user: AdminUser }) {
  const queryClient = useQueryClient();
  const isAdmin = user.role === 'admin';
  const location = useLocation();
  // On a narrow screen the sidebar slides over the page; it closes when a page is picked.
  const [open, setOpen] = useState(false);
  // Not on a redirect (REPLACE): the one from / to the first page can land just after the menu is
  // opened, and would shut it again.
  const navigation = useNavigationType();
  useEffect(() => {
    if (navigation !== 'REPLACE') setOpen(false);
  }, [location.pathname, navigation]);

  async function logout() {
    await api('/auth/logout', { method: 'POST' });
    queryClient.setQueryData(meQueryKey, null);
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== meQueryKey[0] });
  }

  return (
    <div className="shell">
      <aside className="sidebar" id="sidebar" data-open={open}>
        <div className="sidebar-brand">
          <Brand />
        </div>
        <nav aria-label="Main">
          {NAV.map((group) => {
            const items = group.items.filter((item) => isAdmin || !item.adminOnly);
            if (items.length === 0) return null;
            const id = `nav-${group.heading.toLowerCase()}`;
            return (
              <div className="nav-group" role="group" aria-labelledby={id} key={group.heading}>
                <p className="nav-heading" id={id}>
                  {group.heading}
                </p>
                {items.map((item) => (
                  <NavLink key={item.to} to={item.to}>
                    {item.label}
                  </NavLink>
                ))}
                {group.heading === 'System' && <a href="/legal/privacy.html">Privacy</a>}
              </div>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <span className="who">
            <span className="who-email" title={user.email}>
              {user.email}
            </span>
            <span className="badge">{user.role}</span>
          </span>
          <span className="sidebar-actions">
            <ThemeToggle />
            <button className="link" onClick={() => void logout()}>
              Sign out
            </button>
          </span>
        </div>
      </aside>
      <button
        type="button"
        className="sidebar-scrim"
        data-open={open}
        aria-label="Close menu"
        tabIndex={-1}
        onClick={() => setOpen(false)}
      />
      <div className="main">
        <header className="topbar">
          <button
            type="button"
            className="menu-button"
            aria-label="Menu"
            aria-controls="sidebar"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2 4h14M2 9h14M2 14h14" stroke="currentColor" strokeWidth="1.8" />
            </svg>
          </button>
          <Brand />
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
