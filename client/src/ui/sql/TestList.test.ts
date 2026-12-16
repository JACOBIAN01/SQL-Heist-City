import { describe, expect, it } from 'vitest';
import { testList, trimTraceback } from './TestList';

describe('trimTraceback (52.5)', () => {
  it('keeps only the student’s frames, as main.py', () => {
    const stderr = [
      'Traceback (most recent call last):',
      '  File "/piston/jobs/4f2e/main.py", line 3, in <module>',
      '    print(total(xs))',
      '          ^^^^^^^^^',
      '  File "/piston/jobs/4f2e/main.py", line 2, in total',
      '    return sum(int(x) for x in xs)',
      '  File "/piston/packages/python/3.12.0/lib/python3.12/_collections_abc.py", line 9, in <genexpr>',
      '    something internal',
      "ValueError: invalid literal for int() with base 10: 'a'",
    ].join('\n');
    expect(trimTraceback(stderr)).toBe(
      [
        'Traceback (most recent call last):',
        '  File "main.py", line 3, in <module>',
        '    print(total(xs))',
        '          ^^^^^^^^^',
        '  File "main.py", line 2, in total',
        '    return sum(int(x) for x in xs)',
        "ValueError: invalid literal for int() with base 10: 'a'",
      ].join('\n'),
    );
  });

  it('trims a syntax error, which has no traceback header', () => {
    const stderr =
      '  File "/tmp/x/main.py", line 2\n    print(\n         ^\nSyntaxError: \'(\' was never closed\n';
    expect(trimTraceback(stderr)).toBe(
      '  File "main.py", line 2\n    print(\n         ^\nSyntaxError: \'(\' was never closed',
    );
  });

  it('leaves other text alone', () => {
    expect(trimTraceback('debug: 3\r\n')).toBe('debug: 3');
  });
});

describe('testList (52.5)', () => {
  const list = testList([
    { sample: true, passed: true, ms: 12, input: '3', expected: '6\n', got: '6\n', stderr: '' },
    {
      sample: true,
      passed: false,
      failure: 'error',
      ms: 30,
      input: '',
      expected: '0\n',
      got: '',
      stderr:
        'Traceback (most recent call last):\n  File "/j/main.py", line 1, in <module>\nEOFError: EOF when reading a line',
    },
    { sample: false, passed: false, failure: 'timeout', ms: 2000 },
  ]);
  const items = [...list.querySelectorAll('li')];

  it('names each test and how it went', () => {
    expect(items.map((li) => li.querySelector('summary')?.textContent ?? li.textContent)).toEqual([
      '✔ Sample test 1: passed · 12 ms',
      '✘ Sample test 2: stopped with an error · 30 ms',
      '✘ Hidden test 3: ran too long · 2000 ms',
    ]);
  });

  it('opens the first failing sample, with its trimmed error', () => {
    const [passed, failed] = items.map((li) => li.querySelector('details'));
    expect(passed?.open).toBe(false);
    expect(failed?.open).toBe(true);
    expect(failed?.textContent).toContain('(nothing)');
    expect(failed?.querySelector('.sqlp-test-error')?.textContent).toBe(
      'Traceback (most recent call last):\n  File "main.py", line 1, in <module>\nEOFError: EOF when reading a line',
    );
  });

  it('shows nothing more of a hidden test', () => {
    expect(items[2]?.querySelector('details')).toBeNull();
    expect(items[2]?.querySelectorAll('pre')).toHaveLength(0);
  });
});
