import type { ReactNode } from 'react';
import { NavLink, Outlet } from 'react-router';
import { PageHead } from '../components/PageHead';

/**
 * A place in the top bar that holds several pages as tabs (Phase 50.5), so related screens
 * share one address and one heading instead of a line each in the navigation.
 */
export function Section({
  title,
  description,
  tabs,
}: {
  title: string;
  description: ReactNode;
  tabs: readonly { readonly to: string; readonly label: string }[];
}) {
  return (
    <div className="stack">
      <PageHead title={title} description={description} />
      <nav className="tabs" aria-label={title}>
        {tabs.map((t) => (
          <NavLink key={t.to} to={t.to}>
            {t.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
