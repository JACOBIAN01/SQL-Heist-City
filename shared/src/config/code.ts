/**
 * Coding questions (Phase 52): the languages a question may use and the limits on a student's
 * program. Fixed values, not settings: they protect the runner, so a school cannot raise them.
 */
export const CODE_LANGUAGES = ['python'] as const;
export type CodeLanguage = (typeof CODE_LANGUAGES)[number];

/** How printed output is compared: line by line, ignoring trailing spaces and trailing blank lines; or exactly. */
export const CODE_COMPARE_MODES = ['lines', 'exact'] as const;
export type CodeCompareMode = (typeof CODE_COMPARE_MODES)[number];

export const CODE_LIMITS = {
  /** Wall-clock time for one test, ms. */
  testMs: 2000,
  /** Memory for the program, MB. */
  memoryMb: 128,
  /** What one test may print, bytes; more is cut and counts as wrong. */
  outputBytes: 64 * 1024,
  /** Tests in one question (samples and hidden together). */
  tests: 20,
  /** A student's program, the starter or the solution, bytes. */
  codeBytes: 10 * 1024,
  /** One test's input, bytes. */
  inputBytes: 16 * 1024,
  /** All tests of one submission together, ms; tests not started by then are skipped. */
  totalMs: 12_000,
} as const;
