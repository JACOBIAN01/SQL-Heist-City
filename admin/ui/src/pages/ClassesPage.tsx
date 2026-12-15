import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useArchiveClass, useClasses, useCreateClass } from '../api/classes';
import { ClassCard } from '../components/ClassCard';
import { ErrorMessage } from '../components/ErrorMessage';
import { PageHead } from '../components/PageHead';

/** A teacher's classes as cards; a new one needs only a name, the rest has good defaults. */
export function ClassesPage() {
  const [params] = useSearchParams();
  const [showArchived, setShowArchived] = useState(false);
  const classes = useClasses(showArchived);
  const create = useCreateClass();
  const archive = useArchiveClass();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const list = (classes.data ?? []).filter((c) => showArchived || !c.archived);

  return (
    <div className="stack">
      <PageHead
        title="Classes"
        description="A class is a room your students join with its code. Name it now; banks, questions and the room are set up inside."
      />
      <form
        className="card row"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim())
            create.mutate(
              { name: name.trim() },
              { onSuccess: (r) => navigate(`/classes/${r.class.id}`) },
            );
        }}
      >
        <label style={{ flex: '1 1 260px' }}>
          New class
          <input
            aria-label="New class name"
            placeholder="Class name, e.g. CS 2025 Section B"
            value={name}
            autoFocus={params.has('new')}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
          />
        </label>
        <button className="primary" disabled={create.isPending || !name.trim()}>
          Create class
        </button>
      </form>
      <ErrorMessage error={classes.error ?? create.error ?? archive.error} />
      {classes.data && list.length === 0 && (
        <div className="empty">
          <p>No classes yet. Give your first one a name above.</p>
        </div>
      )}
      <div className="grid-3">
        {list.map((c) => (
          <div key={c.id} className="stack tight">
            <ClassCard record={c} />
            {!c.archived && (
              <div className="row">
                <span className="spacer" />
                <button
                  className="link"
                  onClick={() =>
                    window.confirm(`Archive "${c.name}"? Students can no longer join it.`) &&
                    archive.mutate(c.id)
                  }
                >
                  Archive {c.name}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={showArchived}
          onChange={(e) => setShowArchived(e.target.checked)}
        />
        Show archived classes
      </label>
    </div>
  );
}
