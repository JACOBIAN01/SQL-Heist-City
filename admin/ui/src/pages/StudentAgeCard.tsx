import { useState, type FormEvent } from 'react';
import type { AgeStatus } from '@heist/shared';
import { useResetAge, useStudentSearch, type StudentAccount } from '../api/admin';
import { ErrorMessage } from '../components/ErrorMessage';

const STATUS: Record<AgeStatus, { label: string; tone: string }> = {
  ok: { label: 'old enough', tone: 'ok' },
  too_young: { label: 'too young', tone: 'warn' },
  unknown: { label: 'not asked yet', tone: '' },
};

/** Finds a student who gave a wrong birth year and lets them answer again. */
export function StudentAgeCard() {
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const students = useStudentSearch(query);
  const reset = useResetAge();

  function search(e: FormEvent) {
    e.preventDefault();
    reset.reset();
    setQuery(text.trim());
  }

  function askAgain(s: StudentAccount) {
    const sure = window.confirm(
      `Let ${s.displayName} (${s.email}) give their birth year again? Check their real age first.`,
    );
    if (sure) reset.mutate(s.id);
  }

  return (
    <div className="card stack">
      <h2>Age answers</h2>
      <p className="muted">
        A student who gives a birth year below the youngest age is refused and cannot change it. If
        it was a mistake, reset the answer: they are asked again and keep their progress.
      </p>
      <form className="row" onSubmit={search}>
        <label>
          Student name or email
          <input
            type="search"
            maxLength={100}
            value={text}
            onChange={(e) => setText(e.target.value)}
            required
          />
        </label>
        <button type="submit">Find</button>
      </form>
      <ErrorMessage error={students.error ?? reset.error} />
      {reset.isSuccess && (
        <p className="notice" role="status">
          {reset.data.player.displayName} will be asked for their birth year again.
        </p>
      )}
      {students.data?.length === 0 && <p className="muted">No student matches.</p>}
      {students.data && students.data.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Age answer</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {students.data.map((s) => (
                <tr key={s.id}>
                  <td>{s.displayName}</td>
                  <td>{s.email}</td>
                  <td>
                    <span className={`badge ${STATUS[s.ageStatus].tone}`}>
                      {STATUS[s.ageStatus].label}
                    </span>
                  </td>
                  <td>
                    {s.ageStatus === 'too_young' && (
                      <button
                        aria-label={`Reset age answer of ${s.email}`}
                        disabled={reset.isPending}
                        onClick={() => askAgain(s)}
                      >
                        Reset age answer
                      </button>
                    )}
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
