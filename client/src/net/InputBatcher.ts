import { Button, MAX_COMMANDS_PER_MESSAGE, type InputCommand } from '@heist/shared';

/** Buttons whose press is worth a message of its own: what they do is seen by others. */
const URGENT = Button.Fire | Button.Jump;

/**
 * Collects the 60 Hz commands and sends them in batches (~30 per second)
 * instead of one tiny message per tick: fewer frames, same latency budget.
 * A fresh shot or jump does not wait: it takes what was collected with it.
 */
export class InputBatcher {
  private buffer: InputCommand[] = [];
  private lastFlush = Number.NEGATIVE_INFINITY;
  private buttons = 0;
  private urgent = false;

  constructor(
    private readonly send: (commands: readonly InputCommand[]) => void,
    private readonly intervalMs = 33,
  ) {}

  push(command: InputCommand): void {
    if (command.buttons & ~this.buttons & URGENT) this.urgent = true;
    this.buttons = command.buttons;
    this.buffer.push(command);
  }

  /** Sends what is waiting if the interval has passed (or the buffer is nearly a full message). */
  flush(nowMs: number): void {
    if (this.buffer.length === 0) return;
    const due = nowMs - this.lastFlush >= this.intervalMs;
    if (!due && !this.urgent && this.buffer.length < MAX_COMMANDS_PER_MESSAGE) return;
    this.lastFlush = nowMs;
    this.urgent = false;
    while (this.buffer.length > 0) {
      this.send(this.buffer.splice(0, MAX_COMMANDS_PER_MESSAGE));
    }
  }
}
