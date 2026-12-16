import { useEffect, useRef, useState } from 'react';
import {
  BLOOM_LEVELS,
  BLOOM_NAMES,
  RCSBE_DIMENSIONS,
  RCSBE_NAMES,
  SQL_TASKS,
  TASK_KINDS,
  type TaskKind,
} from '@heist/shared';
import { useNavigate, useParams } from 'react-router';
import { useDeleteQuestion, useQuestion, useSaveQuestion } from '../api/questions';
import { useMe } from '../auth/useMe';
import { CodeEditor } from '../components/CodeEditor';
import { ErrorMessage } from '../components/ErrorMessage';
import { PageHead } from '../components/PageHead';
import { STARTER_TEMPLATE, fromDraft, toDraft, type Draft } from '../questions/draft';
import {
  CODE_STARTER,
  CodeSolutionStep,
  CodeTestsStep,
  codeTaskJson,
  codeTaskOf,
  type CodeTaskDraft,
} from '../questions/CodeTaskSteps';
import { PreviewPanel } from '../questions/PreviewPanel';
import { VersionsPanel } from '../questions/VersionsPanel';

type Tab = 'edit' | 'preview' | 'versions';
type Step = 'story' | 'tables' | 'answer';

/** Writing a question in three steps (Phase 50.4); every field stays where it was in the file. */
const STEPS: readonly { readonly id: Step; readonly label: string; readonly detail: string }[] = [
  { id: 'story', label: 'Story', detail: 'What the student reads and does' },
  { id: 'tables', label: 'Tables and data', detail: 'What their query runs on' },
  { id: 'answer', label: 'Answer', detail: 'What a right answer returns' },
];

/** A coding question (Phase 52.6) has no tables: its steps are the story, the tests, the solution. */
const CODE_STEPS: typeof STEPS = [
  STEPS[0] as (typeof STEPS)[number],
  { id: 'tables', label: 'Tests', detail: 'What each program is run on' },
  { id: 'answer', label: 'Solution', detail: 'The starter and the right program' },
];

const TIER_WORDS: Record<number, string> = {
  1: '(first steps)',
  2: '(joins and groups)',
  3: '(several steps)',
  4: '(window and case)',
  5: '(hardest)',
};

const TASK_WORDS: Record<TaskKind, string> = {
  write: 'Write a query',
  fix: 'Fix a broken query',
  faster: 'Make a slow query faster',
  write_db: 'Change the data',
  choice: 'Multiple choice',
  fill: 'Fill in the blanks',
  brief: 'Plan and justify (a written brief)',
  code: 'Write a Python program',
};

function parses(json: string): boolean {
  try {
    JSON.parse(json);
    return true;
  } catch {
    return false;
  }
}

function taskKind(json: string): TaskKind {
  try {
    const kind = (JSON.parse(json) as { kind?: unknown }).kind;
    return (TASK_KINDS as readonly unknown[]).includes(kind) ? (kind as TaskKind) : 'write';
  } catch {
    return 'write';
  }
}

/** The task JSON with another kind; a plain query needs nothing else. */
function withKind(json: string, kind: TaskKind): string {
  if (kind === 'write') return JSON.stringify({ kind: 'write' }, null, 2);
  if (kind === 'code') return codeTaskJson(CODE_STARTER);
  let rest: Record<string, unknown>;
  try {
    rest = JSON.parse(json) as Record<string, unknown>;
  } catch {
    rest = {};
  }
  return JSON.stringify({ ...rest, kind }, null, 2);
}

const slugify = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'new-question';

export function QuestionEditorPage() {
  const params = useParams();
  const isNew = params.id === 'new';
  const id = isNew ? undefined : Number(params.id);
  const question = useQuestion(id);
  const navigate = useNavigate();
  const me = useMe();
  const save = useSaveQuestion();
  const remove = useDeleteQuestion();
  const [draft, setDraft] = useState<Draft | null>(isNew ? toDraft(STARTER_TEMPLATE) : null);
  const [tab, setTab] = useState<Tab>('edit');
  const [step, setStep] = useState<Step>('story');
  // A new question's slug follows its title until someone types one.
  const slugTouched = useRef(!isNew);
  const [localErrors, setLocalErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);

  // Load (or reload after save/rollback) the stored template into the form.
  const loaded = question.data;
  useEffect(() => {
    if (loaded) setDraft(toDraft(loaded.template));
  }, [loaded]);

  if (!isNew && question.isPending) return <p className="muted">Loading…</p>;
  if (question.isError) return <ErrorMessage error={question.error} />;
  if (!draft) return null;

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setSaved(false);
    setDraft({ ...draft, [key]: value });
  };
  const setTitle = (title: string) => {
    setSaved(false);
    setDraft({ ...draft, title, ...(slugTouched.current ? {} : { slug: slugify(title) }) });
  };

  function onSave() {
    if (!draft) return;
    const result = fromDraft(draft);
    if (!result.ok) return setLocalErrors(result.errors);
    setLocalErrors([]);
    save.mutate(
      { ...(id === undefined ? {} : { id }), template: result.template },
      {
        onSuccess: (q) => {
          setSaved(true);
          if (isNew && q) void navigate(`/questions/${q.id}`, { replace: true });
        },
      },
    );
  }

  function onDelete() {
    if (id === undefined) return;
    if (!window.confirm('Delete this question? It disappears from the game; its history is kept.'))
      return;
    remove.mutate(id, { onSuccess: () => void navigate('/questions') });
  }

  const built = fromDraft(draft);
  const kind = taskKind(draft.task);
  const code = kind === 'code' ? codeTaskOf(draft.task) : null;
  const setCode = (task: CodeTaskDraft) => set('task', codeTaskJson(task));
  const steps = code ? CODE_STEPS : STEPS;
  const done: Record<Step, boolean> = {
    story: draft.title.trim() !== '' && draft.story_md.trim() !== '',
    tables: code
      ? code.tests.some((t) => t.sample) && code.tests.some((t) => !t.sample)
      : draft.schema_sql.trim() !== '' && parses(draft.data_gen),
    answer: code
      ? code.solution.trim() !== ''
      : draft.reference_sql.trim() !== '' || !SQL_TASKS.has(kind),
  };
  const next = steps[steps.findIndex((x) => x.id === step) + 1];

  return (
    <div className="stack">
      <PageHead
        back={{ to: '/questions', label: 'Questions' }}
        title={isNew ? 'New question' : draft.title}
        description={
          isNew
            ? code
              ? 'Three steps: the story, the tests a program is run on, and the solution that sets their outputs.'
              : 'Three steps: the story, the tables it runs on, and the answer that grades it.'
            : `Tier ${draft.tier}${loaded ? `, version ${loaded.version}` : ''}. Every save is checked against five sets of generated data.`
        }
        actions={
          <>
            <label className="check">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => set('enabled', e.target.checked)}
              />
              Live in the game
            </label>
            {me.data?.role === 'admin' && !isNew && (
              <button className="danger" onClick={onDelete} disabled={remove.isPending}>
                Delete
              </button>
            )}
            <button className="primary" onClick={onSave} disabled={save.isPending}>
              {save.isPending ? 'Checking and saving…' : 'Save'}
            </button>
          </>
        }
      />
      {saved && <p className="notice">Saved ✓</p>}

      {localErrors.length > 0 && (
        <div className="error" role="alert">
          <ul>
            {localErrors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      <ErrorMessage error={save.error ?? remove.error} />

      <div className="tabs" role="tablist">
        {(['edit', 'preview', ...(isNew ? [] : ['versions'])] as Tab[]).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            className={tab === t ? 'active' : ''}
            onClick={() => setTab(t)}
          >
            {t === 'edit' ? 'Write' : t === 'preview' ? 'Try it' : 'History'}
          </button>
        ))}
      </div>

      {tab === 'edit' && (
        <div className="stack">
          <nav className="steps" aria-label="Steps">
            {steps.map((x, n) => (
              <button
                key={x.id}
                type="button"
                aria-current={step === x.id ? 'step' : undefined}
                onClick={() => setStep(x.id)}
              >
                <span className="step-n" aria-hidden="true">
                  {done[x.id] ? '✓' : n + 1}
                </span>
                <span className="step-text">
                  {x.label}
                  <span>{x.detail}</span>
                </span>
              </button>
            ))}
          </nav>

          {step === 'story' && (
            <div className="card stack">
              <div className="grid-2">
                <label>
                  Title
                  <input value={draft.title} onChange={(e) => setTitle(e.target.value)} />
                </label>
                <div className="row" style={{ flexWrap: 'nowrap' }}>
                  <label>
                    Tier
                    <select
                      value={draft.tier}
                      onChange={(e) => set('tier', Number(e.target.value))}
                    >
                      {[1, 2, 3, 4, 5].map((t) => (
                        <option key={t} value={t}>
                          {t} {TIER_WORDS[t]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label style={{ flex: 1 }}>
                    Topics
                    <input
                      value={draft.topics}
                      placeholder="joins, group-by"
                      onChange={(e) => set('topics', e.target.value)}
                    />
                  </label>
                </div>
              </div>
              <label>
                What the student does
                <select
                  aria-label="Task kind"
                  value={kind}
                  onChange={(e) => set('task', withKind(draft.task, e.target.value as TaskKind))}
                >
                  {TASK_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {TASK_WORDS[k]}
                    </option>
                  ))}
                </select>
              </label>
              {kind !== 'write' && kind !== 'code' && (
                <div className="stack tight">
                  <strong>Details of this task</strong>
                  <p className="hint">
                    What a {TASK_WORDS[kind].toLowerCase()} task needs (see docs/questions.md,
                    &quot;Question types&quot;).
                  </p>
                  <CodeEditor
                    label="task JSON"
                    language="json"
                    value={draft.task}
                    onChange={(v) => set('task', v)}
                    minLines={6}
                  />
                </div>
              )}
              <label>
                Story
                <span className="hint">
                  What the student reads, in Markdown. Write {'{name}'} for a number or word that
                  changes for every student (step 2).
                </span>
                <textarea
                  rows={6}
                  value={draft.story_md}
                  onChange={(e) => set('story_md', e.target.value)}
                />
              </label>
              <div className="stack tight">
                <strong>Hints</strong>
                <span className="hint">
                  Shown one at a time, in this order. The number is the share of the reward a hint
                  costs (0.05 is 5%).
                </span>
                {draft.hints.map((h, i) => (
                  <div className="row" key={i}>
                    <input
                      aria-label={`Hint ${i + 1} text`}
                      style={{ flex: 1 }}
                      value={h.text}
                      onChange={(e) =>
                        set(
                          'hints',
                          draft.hints.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)),
                        )
                      }
                    />
                    <input
                      aria-label={`Hint ${i + 1} cost`}
                      type="number"
                      step="0.01"
                      min="0"
                      style={{ width: 90 }}
                      value={h.cost}
                      onChange={(e) =>
                        set(
                          'hints',
                          draft.hints.map((x, j) =>
                            j === i ? { ...x, cost: Number(e.target.value) } : x,
                          ),
                        )
                      }
                    />
                    <button
                      onClick={() =>
                        set(
                          'hints',
                          draft.hints.filter((_, j) => j !== i),
                        )
                      }
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <div>
                  <button onClick={() => set('hints', [...draft.hints, { text: '', cost: 0.05 }])}>
                    Add hint
                  </button>
                </div>
              </div>
              <details className="more">
                <summary>More options</summary>
                <div className="stack">
                  <div className="grid-2">
                    <label>
                      Slug
                      <input
                        value={draft.slug}
                        onChange={(e) => {
                          slugTouched.current = true;
                          set('slug', e.target.value);
                        }}
                      />
                      <span className="hint">The question&apos;s name in files and links.</span>
                    </label>
                    <label>
                      Marks
                      <input
                        type="number"
                        min={1}
                        max={20}
                        aria-label="Marks"
                        placeholder="Default for the tier"
                        value={draft.marks}
                        onChange={(e) => set('marks', e.target.value)}
                      />
                    </label>
                    <label>
                      What it measures (RCSBE)
                      <select
                        aria-label="RCSBE dimension"
                        value={draft.rcsbe}
                        onChange={(e) => set('rcsbe', e.target.value as Draft['rcsbe'])}
                      >
                        {RCSBE_DIMENSIONS.map((d) => (
                          <option key={d} value={d}>
                            {RCSBE_NAMES[d]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Bloom level
                      <select
                        aria-label="Bloom level"
                        value={draft.bloom}
                        onChange={(e) => set('bloom', e.target.value as Draft['bloom'])}
                      >
                        {BLOOM_LEVELS.map((b) => (
                          <option key={b} value={b}>
                            {BLOOM_NAMES[b]}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="stack tight">
                    <strong>Story themes</strong>
                    <span className="hint">
                      Each student gets the plain question or one of these: tables, columns and
                      words renamed, the same grading. {'[]'} for none.
                    </span>
                    <CodeEditor
                      label="themes JSON"
                      language="json"
                      value={draft.themes}
                      onChange={(v) => set('themes', v)}
                      minLines={4}
                    />
                  </div>
                </div>
              </details>
            </div>
          )}

          {step === 'tables' && code && (
            <CodeTestsStep
              task={code}
              onChange={setCode}
              params={draft.params}
              onParams={(v) => set('params', v)}
            />
          )}
          {step === 'answer' && code && <CodeSolutionStep task={code} onChange={setCode} />}
          {step === 'tables' && !code && (
            <div className="card stack">
              <div className="stack tight">
                <strong>Tables</strong>
                <span className="hint">
                  The CREATE TABLE statements of the student&apos;s database.
                </span>
                <CodeEditor
                  label="Schema SQL"
                  language="sql"
                  value={draft.schema_sql}
                  onChange={(v) => set('schema_sql', v)}
                />
              </div>
              <div className="grid-2">
                <div className="stack tight">
                  <strong>Rows</strong>
                  <span className="hint">
                    How many rows each table gets and how each column is filled, so every student
                    gets different data. Try it shows what comes out.
                  </span>
                  <CodeEditor
                    label="data_gen JSON"
                    language="json"
                    value={draft.data_gen}
                    onChange={(v) => set('data_gen', v)}
                    minLines={10}
                  />
                </div>
                <div className="stack tight">
                  <strong>Values that change per student</strong>
                  <span className="hint">
                    Each one fills its {'{name}'} in the story and the answer.
                  </span>
                  <CodeEditor
                    label="params JSON"
                    language="json"
                    value={draft.params}
                    onChange={(v) => set('params', v)}
                    minLines={10}
                  />
                </div>
              </div>
            </div>
          )}

          {step === 'answer' && !code && (
            <div className="card stack">
              <div className="stack tight">
                <strong>Reference answer</strong>
                <span className="hint">
                  Never shown to students. Their result is compared with what this query returns.
                </span>
                <CodeEditor
                  label="Reference SQL"
                  language="sql"
                  value={draft.reference_sql}
                  onChange={(v) => set('reference_sql', v)}
                />
              </div>
              <fieldset>
                <legend>How strictly answers are compared</legend>
                <div className="bank-picks">
                  <label>
                    <input
                      type="checkbox"
                      checked={draft.order_matters}
                      onChange={(e) => set('order_matters', e.target.checked)}
                    />
                    Row order matters
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={draft.compare_names}
                      onChange={(e) => set('compare_names', e.target.checked)}
                    />
                    Column names must match
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={draft.compare_case}
                      onChange={(e) => set('compare_case', e.target.checked)}
                    />
                    Case-sensitive text
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={draft.allow_empty}
                      onChange={(e) => set('allow_empty', e.target.checked)}
                    />
                    An empty result can be right
                  </label>
                </div>
              </fieldset>
            </div>
          )}

          <div className="row">
            <span className="spacer" />
            {next ? (
              <button onClick={() => setStep(next.id)}>Next: {next.label.toLowerCase()}</button>
            ) : (
              <button onClick={() => setTab('preview')}>Try it as a student</button>
            )}
          </div>
        </div>
      )}

      {tab === 'preview' &&
        (built.ok ? (
          <PreviewPanel template={built.template} />
        ) : (
          <ErrorMessage error={new Error(built.errors.join('; '))} />
        ))}

      {tab === 'versions' && id !== undefined && <VersionsPanel id={id} />}
    </div>
  );
}
