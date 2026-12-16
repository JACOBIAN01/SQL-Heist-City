import type { CodeTestFailure, CodeTestReport } from '@heist/shared';
import { h } from '../dom';

const FAILURE_WORDS: Record<CodeTestFailure, string> = {
  wrong_output: 'printed something else',
  error: 'stopped with an error',
  timeout: 'ran too long',
  memory: 'used too much memory',
  output_limit: 'printed too much',
  skipped: 'not run: out of time',
};

const FRAME = /^(\s*)File "([^"]+)", line (\d+)(.*)$/;

/**
 * A Python error trimmed to the student's own program: frames from inside Python or the runner
 * are dropped, and the path to their file is just "main.py", so the line numbers match the editor.
 * Text that is not a traceback comes back as it was.
 */
export function trimTraceback(stderr: string): string {
  const lines = stderr.replace(/\r\n?/g, '\n').trimEnd().split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const frame = FRAME.exec(line);
    if (!frame) {
      out.push(line);
      continue;
    }
    const [, indent = '', file = '', lineNo, rest] = frame;
    // The frame's own source lines (and the ^^^ under them) are indented further.
    let end = i + 1;
    while (end < lines.length && isUnder(lines[end] ?? '', indent.length)) end++;
    if (file === 'main.py' || file.endsWith('/main.py')) {
      out.push(`${indent}File "main.py", line ${lineNo}${rest}`, ...lines.slice(i + 1, end));
    }
    i = end - 1;
  }
  return out.join('\n');
}

function isUnder(line: string, indent: number): boolean {
  const own = line.length - line.trimStart().length;
  return line.trim() !== '' && own > indent && !FRAME.test(line);
}

/** One line per test: a sample opens to show its input, expected output, output and error. */
export function testList(tests: readonly CodeTestReport[]): HTMLElement {
  let firstFailure = true;
  return h(
    'ol',
    { class: 'sqlp-tests' },
    ...tests.map((t, i) => {
      const name = `${t.sample ? 'Sample' : 'Hidden'} test ${i + 1}`;
      const verdict = t.passed ? 'passed' : FAILURE_WORDS[t.failure ?? 'wrong_output'];
      const head = [
        h('span', { class: 'sqlp-test-mark', text: t.passed ? '✔' : '✘' }),
        ` ${name}: ${verdict}`,
        h('span', { class: 'sqlp-muted', text: ` · ${t.ms} ms` }),
      ];
      const item = { class: `sqlp-test ${t.passed ? 'passed' : 'failed'}` };
      if (!t.sample) return h('li', item, ...head);
      // The first failing sample opens by itself: that is where to look.
      const open = !t.passed && firstFailure;
      if (open) firstFailure = false;
      return h(
        'li',
        item,
        h(
          'details',
          open ? { attrs: { open: '' } } : {},
          h('summary', {}, ...head),
          ...block('Input', t.input || '(nothing)'),
          ...block('Expected output', t.expected ?? ''),
          ...block('Your output', t.got || '(nothing)'),
          ...(t.stderr ? block('Error', trimTraceback(t.stderr), 'sqlp-test-error') : []),
        ),
      );
    }),
  );
}

function block(label: string, text: string, extra = ''): HTMLElement[] {
  return [
    h('div', { class: 'sqlp-example-label', text: label }),
    h('pre', { class: `sqlp-task-sql ${extra}`.trim(), text }),
  ];
}
