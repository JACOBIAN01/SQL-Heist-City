import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useDuplicate, useQuestions, useSetEnabled, type QuestionFilters } from '../api/questions';
import { ErrorMessage } from '../components/ErrorMessage';
import { PageHead } from '../components/PageHead';

export function QuestionListPage() {
  const navigate = useNavigate();
  const [filters, setFilters] = useState<QuestionFilters>({});
  const questions = useQuestions(filters);
  const setEnabled = useSetEnabled();
  const duplicate = useDuplicate();

  /** Applies a filter change; empty values remove the filter. */
  const update = (patch: { [K in keyof QuestionFilters]?: QuestionFilters[K] | undefined }) => {
    const merged = { ...filters, ...patch };
    setFilters(
      Object.fromEntries(
        Object.entries(merged).filter(([, v]) => v !== undefined && v !== ''),
      ) as QuestionFilters,
    );
  };

  const all = questions.data ?? [];
  return (
    <div className="stack">
      <PageHead
        title="Questions"
        description="The school's SQL questions. Every save is checked against five sets of generated data; only questions that are live can be released to a class."
        actions={
          <>
            <Link className="button" to="/questions/import">
              Import or export
            </Link>
            <Link className="button primary" to="/questions/new">
              New question
            </Link>
          </>
        }
      />

      <div
        className="row card"
        role="search"
        style={{ padding: '14px 16px', alignItems: 'center' }}
      >
        <input
          aria-label="Search"
          placeholder="Search by title or slug"
          style={{ flex: '1 1 240px' }}
          value={filters.q ?? ''}
          onChange={(e) => update({ q: e.target.value })}
        />
        <input
          aria-label="Topic"
          placeholder="Topic, e.g. joins"
          value={filters.topic ?? ''}
          onChange={(e) => update({ topic: e.target.value.trim() })}
        />
        <select
          aria-label="Tier filter"
          value={filters.tier ?? ''}
          onChange={(e) => update({ tier: e.target.value ? Number(e.target.value) : undefined })}
        >
          <option value="">Every tier</option>
          {[1, 2, 3, 4, 5].map((t) => (
            <option key={t} value={t}>
              Tier {t}
            </option>
          ))}
        </select>
        <select
          aria-label="Status filter"
          value={filters.enabled === undefined ? '' : String(filters.enabled)}
          onChange={(e) =>
            update({ enabled: e.target.value === '' ? undefined : e.target.value === 'true' })
          }
        >
          <option value="">Live and off</option>
          <option value="true">Live</option>
          <option value="false">Off</option>
        </select>
        {questions.data && <span className="muted">{all.length} shown</span>}
      </div>

      <ErrorMessage error={questions.error ?? setEnabled.error ?? duplicate.error} />

      {questions.isPending ? (
        <p className="muted">Loading…</p>
      ) : questions.data && questions.data.length === 0 ? (
        <div className="empty">
          <p>No questions match. Write one, or import a file.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Question</th>
                <th className="num">Tier</th>
                <th>Topics</th>
                <th>Status</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {all.map((q) => (
                <tr
                  key={q.id}
                  className="clickable"
                  onClick={() => void navigate(`/questions/${q.id}`)}
                >
                  <td>
                    <strong style={{ fontWeight: 600 }}>{q.title}</strong>
                    <div className="hint">{q.slug}</div>
                  </td>
                  <td className="num">{q.tier}</td>
                  <td>{q.topics.join(', ')}</td>
                  <td>
                    <span className={`badge ${q.enabled ? 'ok' : 'off'}`}>
                      {q.enabled ? 'Live' : 'Off'}
                    </span>
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <div className="row-actions">
                      <button
                        disabled={setEnabled.isPending}
                        onClick={() => setEnabled.mutate({ id: q.id, enabled: !q.enabled })}
                      >
                        {q.enabled ? 'Take off' : 'Make live'}
                      </button>
                      <button
                        disabled={duplicate.isPending}
                        onClick={() =>
                          duplicate.mutate(q.id, {
                            onSuccess: (copy) => void navigate(`/questions/${copy?.id}`),
                          })
                        }
                      >
                        Duplicate
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
