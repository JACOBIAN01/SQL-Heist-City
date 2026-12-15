import type { CodeCompareMode } from '@heist/shared';

/** `lines`: line by line, ignoring trailing spaces, Windows line ends and trailing blank lines. */
function normalise(text: string): string {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trimEnd());
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines.join('\n');
}

/** Whether a program printed what a test expects. */
export function sameOutput(got: string, expected: string, mode: CodeCompareMode): boolean {
  return mode === 'exact' ? got === expected : normalise(got) === normalise(expected);
}
