import type { ReactNode } from 'react';
import { Link } from 'react-router';

/** The head of every page: where you came from, the title, one line about it, its actions. */
export function PageHead({
  title,
  description,
  actions,
  back,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  back?: { to: string; label: string };
}) {
  return (
    <div className="page-head">
      <div>
        {back && (
          <Link className="crumb" to={back.to}>
            ← {back.label}
          </Link>
        )}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}
