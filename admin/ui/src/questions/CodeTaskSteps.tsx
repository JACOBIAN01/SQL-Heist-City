import { CODE_LIMITS, type CodeCompareMode } from '@heist/shared';
import { useCodeRunner } from '../api/questions';
import { CodeEditor } from '../components/CodeEditor';

/** A coding question's task as the editor holds it (Phase 52): the form edits these fields. */
export interface CodeTaskDraft {
  readonly kind: 'code';
  readonly language: 'python';
  readonly starter: string;
  readonly solution: string;
  readonly tests: readonly CodeTestDraft[];
  readonly compare: CodeCompareMode;
}

export interface CodeTestDraft {
  readonly input: string;
  /** Absent: the solution's output, worked out for each student. */
  readonly output?: string;
  readonly sample?: boolean;
}

/** A program task that already validates, to edit from. */
export const CODE_STARTER: CodeTaskDraft = {
  kind: 'code',
  language: 'python',
  starter: 'n = int(input())\n',
  solution: 'n = int(input())\nprint(n * 2)\n',
  tests: [
    { input: '3', output: '6', sample: true },
    { input: '50', output: '100' },
  ],
  compare: 'lines',
};

/** The task JSON read as a coding task (fields a hand-edited file left out get their defaults). */
export function codeTaskOf(json: string): CodeTaskDraft {
  try {
    const t = JSON.parse(json) as Partial<CodeTaskDraft>;
    return {
      ...CODE_STARTER,
      ...t,
      kind: 'code',
      language: 'python',
      tests: Array.isArray(t.tests) ? t.tests : CODE_STARTER.tests,
    };
  } catch {
    return CODE_STARTER;
  }
}

export const codeTaskJson = (t: CodeTaskDraft) => JSON.stringify(t, null, 2);

interface StepProps {
  readonly task: CodeTaskDraft;
  readonly onChange: (task: CodeTaskDraft) => void;
}

/** Step 2 of a coding question: the values that change per student, and the tests. */
export function CodeTestsStep({
  task,
  onChange,
  params,
  onParams,
}: StepProps & { readonly params: string; readonly onParams: (json: string) => void }) {
  const setTest = (i: number, patch: Partial<CodeTestDraft>) =>
    onChange({ ...task, tests: task.tests.map((t, j) => (j === i ? { ...t, ...patch } : t)) });
  const withoutOutput = (t: CodeTestDraft): CodeTestDraft => ({
    input: t.input,
    ...(t.sample ? { sample: true } : {}),
  });
  const samples = task.tests.filter((t) => t.sample).length;
  const hidden = task.tests.length - samples;
  return (
    <div className="card stack">
      <div className="stack tight">
        <strong>Values that change per student</strong>
        <span className="hint">
          Each one fills its {'{name}'} in the story and in test inputs, and its {'{{name}}'} in the
          starter and solution code.
        </span>
        <CodeEditor
          label="params JSON"
          language="json"
          value={params}
          onChange={onParams}
          minLines={5}
        />
      </div>
      <div className="stack tight">
        <strong>Tests</strong>
        <span className="hint">
          The program reads a test&apos;s input and must print its output. Students see the samples,
          and Run checks them; Submit also runs the hidden ones. {samples} sample
          {samples === 1 ? '' : 's'}, {hidden} hidden: at least one of each.
        </span>
        {task.tests.map((t, i) => (
          <fieldset key={i} className="stack tight">
            <legend>Test {i + 1}</legend>
            <label className="check">
              <input
                type="checkbox"
                checked={!!t.sample}
                onChange={(e) =>
                  setTest(i, e.target.checked ? { sample: true } : { sample: false })
                }
              />
              Sample: students see it
            </label>
            <label>
              Input
              <textarea
                className="mono"
                rows={3}
                aria-label={`Test ${i + 1} input`}
                value={t.input}
                onChange={(e) => setTest(i, { input: e.target.value })}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={t.output === undefined}
                onChange={(e) =>
                  onChange({
                    ...task,
                    tests: task.tests.map((x, j) =>
                      j !== i ? x : e.target.checked ? withoutOutput(x) : { ...x, output: '' },
                    ),
                  })
                }
              />
              Output: whatever the solution prints (needed when the input has a {'{name}'})
            </label>
            {t.output !== undefined && (
              <label>
                Expected output
                <textarea
                  className="mono"
                  rows={2}
                  aria-label={`Test ${i + 1} output`}
                  value={t.output}
                  onChange={(e) => setTest(i, { output: e.target.value })}
                />
              </label>
            )}
            <div>
              <button
                type="button"
                disabled={task.tests.length <= 2}
                onClick={() => onChange({ ...task, tests: task.tests.filter((_, j) => j !== i) })}
              >
                Remove test {i + 1}
              </button>
            </div>
          </fieldset>
        ))}
        <div>
          <button
            type="button"
            disabled={task.tests.length >= CODE_LIMITS.tests}
            onClick={() => onChange({ ...task, tests: [...task.tests, { input: '' }] })}
          >
            Add test
          </button>
        </div>
      </div>
      <label>
        How output is compared
        <select
          value={task.compare}
          onChange={(e) => onChange({ ...task, compare: e.target.value as CodeCompareMode })}
        >
          <option value="lines">Line by line, ignoring trailing spaces and blank lines</option>
          <option value="exact">Exactly, byte for byte</option>
        </select>
      </label>
    </div>
  );
}

/** Step 3 of a coding question: what the student starts from, and the right program. */
export function CodeSolutionStep({ task, onChange }: StepProps) {
  return (
    <div className="card stack">
      <RunnerNote />
      <div className="stack tight">
        <strong>Starter code</strong>
        <span className="hint">What the student&apos;s editor starts with. It must not pass.</span>
        <CodeEditor
          label="Starter code"
          language="python"
          value={task.starter}
          onChange={(starter) => onChange({ ...task, starter })}
        />
      </div>
      <div className="stack tight">
        <strong>Solution</strong>
        <span className="hint">
          Never shown to students. A test without an output expects what this prints for its input.
        </span>
        <CodeEditor
          label="Solution code"
          language="python"
          value={task.solution}
          onChange={(solution) => onChange({ ...task, solution })}
          minLines={8}
        />
      </div>
    </div>
  );
}

/** Whether saving will run the solution, in plain words. */
function RunnerNote() {
  const runner = useCodeRunner();
  if (!runner.data) return null;
  if (runner.data.available)
    return (
      <p className="hint">
        Saving runs the solution on five students&apos; tests: it must pass them all, and the
        starter must fail at least one.
      </p>
    );
  return (
    <div className="callout" role="status">
      <span>
        <strong>Programs are not checked right now.</strong>{' '}
        {runner.data.configured
          ? 'The code runner is not answering, so saving will not run the solution. Students get no coding questions until it answers again.'
          : 'No code runner is set up (CODE_RUNNER_URL), so saving will not run the solution, and the game hands out no coding questions.'}
      </span>
    </div>
  );
}
