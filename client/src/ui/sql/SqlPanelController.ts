import type {
  CheatOutcome,
  CodeTestReport,
  HintReveal,
  PublicChallenge,
  RunResult,
  SubmitResult,
} from '@heist/shared';
import { ChallengeConnectionError, type ChallengeApi } from '../../net/ChallengeApi';
import { h } from '../dom';
import { MemoryDraftStore, type DraftStore } from './DraftStore';
import { formatClock, hintCostText, rewardLabel } from './labels';
import { CONNECTION_MESSAGE, hintFailureMessage, reasonMessage } from './messages';
import { ProblemPane } from './ProblemPane';
import type { SqlPanel } from './SqlPanel';
import { TaskSwitcher, type TaskOption, type TaskSource } from './TaskSwitcher';
import { WorkPane } from './WorkPane';

/** Under this much time left the timer turns red. */
const URGENT_MS = 30_000;

export interface SolvedInfo {
  readonly rewardKey: string;
  readonly target: string | null;
}

export interface SqlPanelControllerDeps {
  readonly panel: SqlPanel;
  readonly api: ChallengeApi;
  /** The server accepted the answer; the game applies the reward it announces. */
  readonly onSolved?: (info: SolvedInfo) => void;
  /** A hint was revealed for the first time; the game deducts its cost (once). */
  readonly onHintCharged?: (hint: HintReveal) => void;
  /** Tasks the player can switch between (heal, guns, vault locks…). */
  readonly tasks?: TaskSource;
  /** Where unsent queries are remembered per task. Defaults to memory. */
  readonly drafts?: DraftStore;
}

// Pattern: Facade — Why: the game talks to one object ("start a task") while
// the panel's pieces (problem pane, editor, results, network) stay hidden and
// individually testable behind it.
export class SqlPanelController {
  private readonly problem: ProblemPane;
  private readonly work: WorkPane;
  private challenge: PublicChallenge | null = null;
  private busy = false;
  /** End of the server's wrong-answer lockout (server clock, epoch ms); 0 = not locked. */
  private lockedUntil = 0;
  private revealed: HintReveal[] = [];
  private task: TaskOption | null = null;
  private readonly drafts: DraftStore;
  private readonly switcher: TaskSwitcher;
  private ticker: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly deps: SqlPanelControllerDeps) {
    this.drafts = deps.drafts ?? new MemoryDraftStore();
    this.switcher = new TaskSwitcher(
      deps.panel.slots.switcher,
      deps.tasks ?? [],
      (task) => void this.start(task),
    );
    this.problem = new ProblemPane(deps.panel.slots.problem, (sql) => {
      this.work.editor.setValue(sql);
      const key = this.draftKey();
      if (key) this.drafts.set(key, sql);
      this.work.editor.focus();
    });
    this.work = new WorkPane(deps.panel.slots.work, {
      onRun: () => void this.run(),
      onSubmit: () => void this.submit(),
      onHint: () => void this.hint(),
      // Every keystroke is remembered under the current task, so switching away and back keeps it.
      onChange: (text) => {
        const key = this.draftKey();
        if (key) this.drafts.set(key, text);
      },
    });
    this.problem.showMessage('No task yet.');
    // Closing the panel gives the task up; minimising keeps it (and its timer) running.
    deps.panel.onStateChange((state) => {
      if (state === 'closed') this.leave();
    });
  }

  /**
   * Asks the server for a task and opens the panel on it. Starting a different
   * task drops the old question (the server issues a new one); what the
   * player typed for each task is kept.
   */
  async start(task: TaskOption): Promise<void> {
    const { panel, api } = this.deps;
    this.task = task;
    this.switcher.setCurrent(task.key);
    this.work.editor.setValue(this.drafts.get(task.key));
    this.endTask();
    this.revealed = [];
    this.work.editor.setReadOnly(false);
    this.problem.showMessage('Getting your task…');
    this.work.result.showIdle();
    panel.open();
    this.setBusy(true);
    try {
      const result = await api.request(task.key, task.target);
      if (!result.ok) {
        this.problem.showMessage(reasonMessage(result.reason, this.secondsUntil(result.retryAt)));
        return;
      }
      this.challenge = result.challenge;
      this.showHeader(result.challenge);
      this.problem.show(result.challenge);
      const view = this.problem.task;
      // A program gets the Python editor (downloaded the first time) and its own draft, so a
      // query typed for this task earlier is not mixed with code.
      await this.work.editor.setLanguage(view?.program ?? 'sql');
      if (this.challenge !== result.challenge) return; // another task was picked meanwhile
      this.work.editor.setSchema(result.challenge.tables);
      this.deps.panel.setBarSchema(result.challenge.tables);
      if (view?.program) this.work.editor.setValue(this.drafts.get(this.draftKey() ?? ''));
      this.work.setEditorShown(view?.usesEditor ?? true);
      // Fix and faster tasks start from the given query, and a program from its starter
      // (unless the player already changed it).
      if (view?.startSql && !this.work.editor.getValue().trim())
        this.work.editor.setValue(view.startSql);
      this.refreshHintButton();
      this.startTicker();
      this.tick();
      this.work.editor.focus();
    } catch (err) {
      this.problem.showMessage(this.describe(err));
    } finally {
      this.setBusy(false);
    }
  }

  /** "What do you need?": opens the panel with the task menu showing, whatever is (or is not) in progress. */
  pick(): void {
    this.deps.panel.open();
    this.switcher.open();
  }

  /** Free preview of the current query. */
  async run(): Promise<void> {
    const challenge = this.challenge;
    if (!challenge || this.busy) return;
    const text = this.work.editor.getValue();
    const program = this.problem.task?.program;
    if (!text.trim()) {
      this.work.result.showMessage(program ? 'Write a program first.' : 'Write a query first.');
      return;
    }
    this.setBusy(true);
    this.work.result.showMessage(program ? 'Running your program on the samples…' : 'Running…');
    try {
      this.showRunResult(
        await (program
          ? this.deps.api.run(challenge.id, '', { code: text })
          : this.deps.api.run(challenge.id, text.trim())),
      );
    } catch (err) {
      this.work.result.showMessage(this.describe(err), 'error');
    } finally {
      this.setBusy(false);
    }
  }

  /** Reveals the next hint. The server orders and charges; we show what it returns. */
  async hint(): Promise<void> {
    const challenge = this.challenge;
    if (!challenge || this.busy || this.revealed.length >= challenge.hintCosts.length) return;
    this.setBusy(true);
    try {
      const result = await this.deps.api.hint(challenge.id, this.revealed.length);
      if (!result.ok) {
        if (result.reason === 'expired') this.expire();
        else this.work.result.showMessage(hintFailureMessage(result.reason), 'error');
        return;
      }
      this.revealed = [...this.revealed, result.hint];
      this.problem.showHints(this.revealed);
      this.refreshHintButton();
      if (result.hint.charged) this.deps.onHintCharged?.(result.hint);
    } catch (err) {
      this.work.result.showMessage(this.describe(err), 'error');
    } finally {
      this.setBusy(false);
    }
  }

  /** Graded attempt. The server decides; we only show its verdict. */
  async submit(): Promise<void> {
    const challenge = this.challenge;
    if (!challenge || this.busy) return;
    const text = this.work.editor.getValue();
    const sql = text.trim();
    const view = this.problem.task;
    if (!sql && !view?.formAnswer) {
      this.work.result.showMessage(
        view?.program ? 'Write a program first.' : 'Write a query first.',
      );
      return;
    }
    if (this.lockoutSeconds() > 0) {
      this.work.result.showMessage(
        `Locked out — try again in ${this.lockoutSeconds()} s.`,
        'wrong',
      );
      return;
    }
    this.setBusy(true);
    this.work.result.showMessage(
      view?.program ? 'Running your program on every test…' : 'Checking your answer…',
    );
    try {
      this.showSubmitResult(
        await (view?.program
          ? this.deps.api.submit(challenge.id, '', { code: text })
          : this.deps.api.submit(
              challenge.id,
              view?.usesEditor === false ? '' : sql,
              ...(view?.formAnswer ? [view.answer()] : []),
            )),
      );
    } catch (err) {
      this.work.result.showMessage(this.describe(err), 'error');
    } finally {
      this.setBusy(false);
    }
  }

  /** Whether a question is open to be passed with the cheat code (Phase 37). */
  get hasOpenTask(): boolean {
    return this.challenge !== null && !this.busy;
  }

  /**
   * Types the cheat code for the open question. The server decides; a pass closes the question like a
   * correct answer would (the reward is applied by the game) but says plainly what happened.
   */
  async cheat(code: string): Promise<CheatOutcome | 'no_task'> {
    const challenge = this.challenge;
    const cheat = this.deps.api.cheat?.bind(this.deps.api);
    if (!challenge || !cheat) return 'no_task';
    this.setBusy(true);
    try {
      const outcome = await cheat(challenge.id, code);
      if (outcome.ok) {
        this.clearDraft();
        this.endTask();
        this.work.editor.setReadOnly(true);
        this.work.result.showWith(
          `✔ Passed with the cheat code. ${rewardLabel(outcome.rewardKey)} unlocked.`,
          'ok',
          h(
            'p',
            {},
            h('button', {
              class: 'sqlp-btn primary',
              text: 'Continue',
              attrs: { type: 'button' },
              on: { click: () => this.deps.panel.close() },
            }),
          ),
        );
        this.deps.onSolved?.({ rewardKey: outcome.rewardKey, target: outcome.target });
      }
      return outcome;
    } catch (err) {
      this.work.result.showMessage(this.describe(err), 'error');
      return { ok: false, reason: 'refused' };
    } finally {
      this.setBusy(false);
    }
  }

  destroy(): void {
    this.stopTicker();
    this.work.destroy();
  }

  private showSubmitResult(result: SubmitResult): void {
    const view = this.work.result;
    switch (result.status) {
      case 'correct':
        this.clearDraft();
        this.endTask();
        this.work.editor.setReadOnly(true);
        view.showWith(
          `✔ Correct! ${rewardLabel(result.rewardKey)} unlocked.`,
          'ok',
          h(
            'p',
            {},
            h('button', {
              class: 'sqlp-btn primary',
              text: 'Continue',
              attrs: { type: 'button' },
              on: { click: () => this.deps.panel.close() },
            }),
          ),
        );
        this.deps.onSolved?.({ rewardKey: result.rewardKey, target: result.target });
        return;
      case 'answered':
        // One go (multiple choice, blanks): the question is over; part marks still count.
        this.clearDraft();
        this.endTask();
        this.work.editor.setReadOnly(true);
        view.showWith(
          `✘ ${result.feedback.message} (${Math.round(result.share * 100)}% of the marks)`,
          'wrong',
          this.closeButton('Close'),
        );
        return;
      case 'received':
        this.clearDraft();
        this.endTask();
        this.work.editor.setReadOnly(true);
        view.showWith('✔ Handed in. Your teacher will mark it.', 'ok', this.closeButton('Close'));
        return;
      case 'wrong':
        if (result.feedback.tests)
          view.showTests(`✘ ${result.feedback.message}`, 'wrong', result.feedback.tests);
        else view.showMessage(`✘ Not quite. ${withAdvice(result.feedback)}`, 'wrong');
        this.lockOut(result.lockedUntil);
        return;
      case 'locked': {
        this.lockOut(result.lockedUntil);
        view.showMessage(`Locked out — try again in ${this.lockoutSeconds()} s.`, 'wrong');
        return;
      }
      case 'rejected':
        if (result.reason === 'expired') this.expire();
        else
          view.showMessage(
            reasonMessage(result.reason, this.secondsUntil(result.retryAt)),
            'error',
          );
        return;
    }
  }

  /** Where what is typed for this task is kept: a program apart from a query for the same task. */
  private draftKey(): string | null {
    if (!this.task) return null;
    const program = this.challenge ? this.problem.task?.program : undefined;
    return program ? `${this.task.key}#${program}` : this.task.key;
  }

  private clearDraft(): void {
    const key = this.draftKey();
    if (key) this.drafts.clear(key);
  }

  private closeButton(text: string): HTMLElement {
    return h(
      'p',
      {},
      h('button', {
        class: 'sqlp-btn primary',
        text,
        attrs: { type: 'button' },
        on: { click: () => this.deps.panel.close() },
      }),
    );
  }

  private showRunResult(result: RunResult): void {
    const view = this.work.result;
    if (result.ok) {
      if ('preview' in result)
        view.showPreview(result.preview.columns, result.preview.rows, result.preview.truncated);
      else view.showTests(runSummary(result.tests), 'info', result.tests);
    } else if (result.reason === 'sql') {
      view.showMessage(withAdvice(result.feedback), 'error');
    } else if (result.reason === 'expired') {
      this.expire();
    } else {
      view.showMessage(reasonMessage(result.reason, this.secondsUntil(result.retryAt)), 'error');
    }
  }

  private showHeader(challenge: PublicChallenge): void {
    const { slots } = this.deps.panel;
    slots.title.textContent = challenge.title;
    slots.tier.textContent = `T${challenge.tier}`;
    this.deps.panel.setTaskIcon(challenge.rewardKey, challenge.tier);
    this.deps.panel.setBarText(challenge.title, '');
  }

  // --- wrong-answer lockout: the server decides the end time; we count down to it.

  private lockOut(until: number): void {
    this.lockedUntil = until;
    this.work.setSubmitLocked(true);
    this.startTicker();
    this.tick();
  }

  private clearLockout(): void {
    this.lockedUntil = 0;
    this.work.setSubmitLocked(false);
    this.work.setSubmitLabel();
  }

  private lockoutSeconds(): number {
    return this.lockedUntil === 0
      ? 0
      : Math.max(0, Math.ceil((this.lockedUntil - this.deps.api.serverNow()) / 1000));
  }

  private tick(): void {
    this.tickLockout();
    this.tickExpiry();
  }

  private tickLockout(): void {
    if (this.lockedUntil === 0) return;
    const seconds = this.lockoutSeconds();
    if (seconds > 0) this.work.setSubmitLabel(`Locked ${seconds} s`);
    else this.clearLockout();
  }

  // --- task timer: the server set `expiresAt`; running out costs nothing.

  private tickExpiry(): void {
    const challenge = this.challenge;
    if (!challenge) return;
    const remaining = challenge.expiresAt - this.deps.api.serverNow();
    if (remaining <= 0) {
      this.expire();
      return;
    }
    const { slots } = this.deps.panel;
    slots.timer.textContent = formatClock(remaining);
    slots.timer.dataset.urgent = String(remaining <= URGENT_MS);
    this.deps.panel.setBarText(challenge.title, formatClock(remaining));
  }

  private expire(): void {
    const challenge = this.challenge;
    if (!challenge) return;
    this.endTask();
    this.work.editor.setReadOnly(true);
    void this.deps.api.abandon().catch(() => undefined);
    const { slots } = this.deps.panel;
    slots.timer.textContent = 'Expired';
    slots.timer.dataset.urgent = 'true';
    this.deps.panel.setBarText(challenge.title, 'Expired');
    const task = this.task;
    this.work.result.showWith(
      '⏱ Time ran out — this task expired. There is no penalty.',
      'error',
      h(
        'p',
        { class: 'sqlp-toolbar' },
        task
          ? h('button', {
              class: 'sqlp-btn primary',
              text: 'Get a new question',
              attrs: { type: 'button' },
              on: { click: () => void this.start(task) },
            })
          : null,
        h('button', {
          class: 'sqlp-btn',
          text: 'Close',
          attrs: { type: 'button' },
          on: { click: () => this.deps.panel.close() },
        }),
      ),
    );
  }

  /** The task is over (solved, expired, abandoned or replaced): stop timers and lock the controls. */
  private endTask(): void {
    this.challenge = null;
    this.stopTicker();
    this.clearLockout();
    this.work.setHint(null);
    this.work.setBusy(true); // no task: Run / Submit stay off until a new one starts
    this.deps.panel.slots.timer.textContent = '';
    this.deps.panel.slots.timer.dataset.urgent = 'false';
  }

  /** Panel closed: tell the server this player gave the task up. */
  private leave(): void {
    if (!this.challenge) return;
    this.endTask();
    void this.deps.api.abandon().catch(() => undefined);
  }

  private startTicker(): void {
    this.ticker ??= setInterval(() => this.tick(), 250);
  }

  private stopTicker(): void {
    clearInterval(this.ticker);
    this.ticker = undefined;
  }

  private refreshHintButton(): void {
    const challenge = this.challenge;
    if (
      !challenge ||
      challenge.hintCosts.length === 0 ||
      this.revealed.length >= challenge.hintCosts.length
    ) {
      this.work.setHint(null);
      return;
    }
    const n = this.revealed.length;
    const cost = hintCostText(challenge.hintCosts[n] ?? 0, challenge.hintCostMode);
    this.work.setHint(
      `Hint ${n + 1}/${challenge.hintCosts.length} · ${cost}`,
      `Reveal the next hint (${cost})`,
    );
  }

  private setBusy(busy: boolean): void {
    this.busy = busy;
    this.work.setBusy(busy || this.challenge === null);
  }

  private secondsUntil(serverTime: number | undefined): number | undefined {
    return serverTime === undefined
      ? undefined
      : Math.max(0, Math.ceil((serverTime - this.deps.api.serverNow()) / 1000));
  }

  private describe(err: unknown): string {
    return err instanceof ChallengeConnectionError
      ? CONNECTION_MESSAGE
      : 'Something went wrong. Try again.';
  }
}

/** The message, and under it what an error usually means and what to try (when known). */
function withAdvice(feedback: { message: string; advice?: string | undefined }): string {
  return feedback.advice ? `${feedback.message}\n\nTip: ${feedback.advice}` : feedback.message;
}

/** Run's line above the samples: Run never grades, so it says only how many passed. */
function runSummary(tests: readonly CodeTestReport[]): string {
  const passed = tests.filter((t) => t.passed).length;
  return `${passed} of ${tests.length} sample test${tests.length === 1 ? '' : 's'} passed. Run checks only the samples; Submit runs the hidden tests too.`;
}
