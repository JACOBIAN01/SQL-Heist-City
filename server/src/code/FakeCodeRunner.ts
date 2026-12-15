import type { CodeRunner, CodeRunRequest, TestRun } from './CodeRunner';
import { CodeRunnerUnavailable } from './CodeRunner';

/**
 * A runner for tests: `behave` decides what a program does with one input, in this process. It
 * never runs the code, so it is safe; it only stands in for the sealed runner.
 */
export class FakeCodeRunner implements CodeRunner {
  readonly requests: CodeRunRequest[] = [];
  down = false;

  constructor(
    private readonly behave: (code: string, input: string) => Partial<TestRun> = () => ({}),
  ) {}

  async probe(): Promise<boolean> {
    return !this.down;
  }

  async run(request: CodeRunRequest): Promise<TestRun[]> {
    this.requests.push(request);
    if (this.down) throw new CodeRunnerUnavailable('the fake runner is down');
    return request.inputs.map((input) => ({
      status: 'ok',
      stdout: '',
      stderr: '',
      ms: 1,
      ...this.behave(request.code, input),
    }));
  }
}
