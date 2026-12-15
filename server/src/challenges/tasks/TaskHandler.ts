import type {
  CodeTestReport,
  PublicTask,
  QuestionTemplate,
  TaskAnswer,
  TaskKind,
} from '@heist/shared';
import type { CodeRunner } from '../../code/CodeRunner';
import type { Grader } from '../../sql/Grader';
import type { Feedback } from '../../sql/FeedbackBuilder';
import type { QueryResult } from '../../sql/SqlSandbox';
import type { Variant } from '../../variants/VariantBuilder';

/** Everything a task needs about its question. */
export interface TaskContext {
  readonly template: QuestionTemplate;
  readonly variant: Variant;
  readonly grader: Grader;
  /** Runs programs (coding questions); absent when no runner is set up. */
  readonly runner?: CodeRunner;
}

/** One test of a program, for this student (server-only). */
export interface PreparedCodeTest {
  /** The input with this student's values filled in. */
  readonly input: string;
  /** What it must print: as written, or what the solution printed; absent without a runner. */
  readonly output?: string;
  readonly sample: boolean;
}

/** What a task works out once, when the question is issued (server-only). */
export interface PreparedTask {
  /** The right rows (or the right state, for write tasks); absent for non-SQL tasks. */
  readonly expected?: QueryResult;
  /** What the pop-up shows. */
  readonly public: PublicTask;
  /** Whether the free Run button works (SQL tasks only). */
  readonly canRun: boolean;
  /** Whether a worked example (expected output) makes sense. */
  readonly hasExample: boolean;
  /** One submit only (multiple choice, fill, brief): the answer is final. */
  readonly oneGo: boolean;
  /** A coding question's tests for this student. */
  readonly codeTests?: readonly PreparedCodeTest[];
}

/** The free Run of a task that checks something other than rows (a program's sample tests). */
export type TaskTryOut =
  | { readonly status: 'ok'; readonly tests: readonly CodeTestReport[] }
  | { readonly status: 'error'; readonly feedback: Feedback }
  | { readonly status: 'unavailable'; readonly reason: string };

export type TaskGrade =
  /** Passed (gets the reward); `share` below 1 when a part-marked task passed with some parts wrong. */
  | { readonly status: 'correct'; readonly share: number }
  | { readonly status: 'wrong'; readonly feedback: Feedback }
  | { readonly status: 'error'; readonly feedback: Feedback }
  | { readonly status: 'answered'; readonly feedback: Feedback; readonly share: number }
  | { readonly status: 'received' }
  | { readonly status: 'unavailable'; readonly reason: string };

export interface Submission {
  readonly sql: string;
  readonly answer?: TaskAnswer;
}

/**
 * One kind of task: how it is prepared, shown and graded.
 *
 * Pattern: Strategy (+ registry) — Why: adding a kind of question (Phase 17) is one new class
 * registered by its kind; the challenge service, socket and pop-up do not change.
 */
export interface TaskHandler {
  readonly kind: TaskKind;
  prepare(ctx: TaskContext): Promise<PreparedTask>;
  grade(ctx: TaskContext, prepared: PreparedTask, submission: Submission): Promise<TaskGrade>;
  /** Run for free; SQL tasks leave it out and Run previews rows through the grader. */
  tryOut?(ctx: TaskContext, prepared: PreparedTask, submission: Submission): Promise<TaskTryOut>;
}
