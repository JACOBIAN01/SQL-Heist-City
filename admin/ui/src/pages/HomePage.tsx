import { Link } from 'react-router';
import { consentIsCurrent } from '@heist/shared';
import { useBriefs } from '../api/analytics';
import { useClasses } from '../api/classes';
import { useQuestions } from '../api/questions';
import { useMe } from '../auth/useMe';
import { ClassCard } from '../components/ClassCard';
import { ErrorMessage } from '../components/ErrorMessage';

/** "anna.k@school.org" → "Anna". */
function firstName(email: string): string {
  const word = email.split('@')[0]?.split(/[._-]+/)[0] ?? '';
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * Where a teacher lands (Phase 50.2): what is waiting for them first, then their classes.
 * Nothing here is configured; every line leads to the page where it is done.
 */
export function HomePage() {
  const me = useMe().data;
  const classes = useClasses();
  const briefs = useBriefs('unmarked');
  const questions = useQuestions({});
  const active = (classes.data ?? []).filter((c) => !c.archived);
  const waitingBriefs = briefs.data?.briefs.length ?? 0;
  const noTerms = active.filter((c) => !consentIsCurrent(c.consent));
  const live = (questions.data ?? []).filter((q) => q.enabled).length;

  const todo: { to: string; title: string; detail: string }[] = [];
  if (waitingBriefs > 0)
    todo.push({
      to: '/briefs',
      title: `${waitingBriefs} brief${waitingBriefs === 1 ? '' : 's'} to mark`,
      detail: 'Marks go into each student’s profile as soon as you save.',
    });
  for (const c of noTerms)
    todo.push({
      to: `/classes/${c.id}/setup`,
      title: `Accept the school terms for ${c.name}`,
      detail: 'Students cannot join until the terms are accepted.',
    });
  if (classes.data && active.length === 0)
    todo.push({
      to: '/classes',
      title: 'Create your first class',
      detail: 'A class gives your students a code to join the same city.',
    });

  return (
    <div className="stack" style={{ gap: 28 }}>
      <section className="welcome">
        <div>
          <h1>{me ? `Hi ${firstName(me.email)}` : 'Welcome'}</h1>
          <p>
            {active.length === 0
              ? 'Set up a class, release a few questions, and open the room when your students are ready.'
              : `${active.length} class${active.length === 1 ? '' : 'es'} and ${live} questions ready to ask.`}
          </p>
          <div className="page-actions">
            <Link className="button primary" to="/classes?new">
              New class
            </Link>
            <Link className="button" to="/questions/new">
              Write a question
            </Link>
          </div>
        </div>
        <div className="stack tight">
          <h2>Needs you</h2>
          {todo.length === 0 ? (
            <p className="muted">Nothing is waiting for you.</p>
          ) : (
            <ul className="todo">
              {todo.slice(0, 4).map((t) => (
                <li key={t.to + t.title}>
                  <Link to={t.to}>
                    <span className="todo-mark" aria-hidden="true" />
                    <span className="todo-text">
                      <strong>{t.title}</strong>
                      <span>{t.detail}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <ErrorMessage error={classes.error ?? briefs.error} />

      <section className="stack">
        <div className="section-head">
          <h2>Your classes</h2>
          {active.length > 0 && <Link to="/classes">Show all</Link>}
        </div>
        {classes.isPending && <p className="muted">Loading…</p>}
        {active.length > 0 && (
          <div className="grid-3">
            {active.slice(0, 6).map((c) => (
              <ClassCard key={c.id} record={c} />
            ))}
          </div>
        )}
        {classes.data && active.length === 0 && (
          <div className="empty">
            <p>You have no classes yet.</p>
            <Link className="button primary" to="/classes?new">
              Create a class
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
