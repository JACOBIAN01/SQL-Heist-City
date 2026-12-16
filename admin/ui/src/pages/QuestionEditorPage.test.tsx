import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { questionTemplateSchema } from '@heist/shared';
import { sampleQuestion } from '@heist/shared/fixtures';
import { fakeApi, renderWithProviders, teacher } from '../testing/render';
import { QuestionEditorPage } from './QuestionEditorPage';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const template = questionTemplateSchema.parse(sampleQuestion);
const detail = (over: object = {}) => ({
  id: 7,
  slug: template.slug,
  title: template.title,
  tier: 1,
  topics: template.topic,
  enabled: true,
  version: 2,
  updatedAt: '',
  template,
  ...over,
});

function renderEditor(path: string) {
  return renderWithProviders(
    <Routes>
      <Route path="/questions/:id" element={<QuestionEditorPage />} />
    </Routes>,
    path,
  );
}

describe('QuestionEditorPage', () => {
  it('loads a question, edits the title and saves with PUT', async () => {
    const calls = fakeApi({
      'GET /auth/me': () => ({ body: { user: teacher } }),
      'GET /questions/7': () => ({ body: { question: detail() } }),
      'PUT /questions/7': (body) => ({
        body: { question: detail({ title: (body as { title: string }).title, version: 3 }) },
      }),
    });
    renderEditor('/questions/7');
    const title = await screen.findByLabelText('Title');
    const user = userEvent.setup();
    await user.clear(title);
    await user.type(title, 'Renamed heist');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved ✓')).toBeTruthy();
    const put = calls.find((c) => c.method === 'PUT');
    expect(put?.body).toMatchObject({
      title: 'Renamed heist',
      slug: template.slug,
      data_gen: template.data_gen,
    });
  });

  it('shows server validation errors per seed', async () => {
    fakeApi({
      'GET /auth/me': () => ({ body: { user: teacher } }),
      'GET /questions/7': () => ({ body: { question: detail() } }),
      'PUT /questions/7': () => ({
        status: 422,
        body: {
          error: {
            code: 'question_invalid',
            message: 'The reference query failed on 5 of 5 test seeds',
            details: [{ seed: 'validate-1', issues: ['error'], error: 'no such column: nope' }],
          },
        },
      }),
    });
    renderEditor('/questions/7');
    await screen.findByLabelText('Title');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Save' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('failed on 5 of 5');
    expect(alert.textContent).toContain('no such column: nope');
  });

  it('starts new questions from a valid starter and creates with POST', async () => {
    const calls = fakeApi({
      'GET /auth/me': () => ({ body: { user: teacher } }),
      'POST /questions': () => ({ status: 201, body: { question: detail({ id: 9 }) } }),
      'GET /questions/9': () => ({ body: { question: detail({ id: 9 }) } }),
    });
    renderEditor('/questions/new');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Save' }));
    await screen.findByText('Saved ✓');
    const post = calls.find((c) => c.method === 'POST');
    expect(questionTemplateSchema.safeParse(post?.body).success).toBe(true);
  });

  it('writes a question in three steps, each holding its own fields (50.4)', async () => {
    fakeApi({
      'GET /auth/me': () => ({ body: { user: teacher } }),
      'GET /questions/7': () => ({ body: { question: detail() } }),
    });
    renderEditor('/questions/7');
    const user = userEvent.setup();
    const steps = await screen.findByRole('navigation', { name: 'Steps' });
    expect(
      within(steps)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual([
      expect.stringContaining('Story'),
      expect.stringContaining('Tables and data'),
      expect.stringContaining('Answer'),
    ]);
    // The story step: no SQL, no generator JSON, and the rare fields are folded away.
    expect(screen.getByLabelText('Title')).toBeTruthy();
    expect(screen.queryByLabelText('Schema SQL')).toBeNull();
    expect(screen.queryByLabelText('Reference SQL')).toBeNull();
    expect(screen.getByText('More options').closest('details')?.open).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Next: tables and data' }));
    expect(screen.getByLabelText('Schema SQL')).toBeTruthy();
    expect(screen.queryByLabelText('Title')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Next: answer' }));
    expect(screen.getByLabelText('Reference SQL')).toBeTruthy();
    expect(screen.getByLabelText('Row order matters')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Try it as a student' }));
    expect(screen.getByRole('tab', { name: 'Try it' }).getAttribute('aria-selected')).toBe('true');
  });

  it('names a new question from its title, and picks the task kind from a list', async () => {
    const calls = fakeApi({
      'GET /auth/me': () => ({ body: { user: teacher } }),
      'POST /questions': () => ({ status: 201, body: { question: detail({ id: 9 }) } }),
      'GET /questions/9': () => ({ body: { question: detail({ id: 9 }) } }),
    });
    renderEditor('/questions/new');
    const user = userEvent.setup();
    const title = await screen.findByLabelText('Title');
    await user.clear(title);
    await user.type(title, 'Who owes the bank?');
    expect(screen.queryByLabelText('task JSON')).toBeNull();
    await user.selectOptions(screen.getByLabelText('Task kind'), 'fix');
    expect(screen.getByLabelText('task JSON')).toBeTruthy();
    await user.selectOptions(screen.getByLabelText('Task kind'), 'write');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Saved ✓');
    expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({
      title: 'Who owes the bank?',
      slug: 'who-owes-the-bank',
    });
  });
});

describe('QuestionEditorPage: a Python question (52.6)', () => {
  function newCodeQuestion(runner = { configured: false, available: false }) {
    const calls = fakeApi({
      'GET /auth/me': () => ({ body: { user: teacher } }),
      'GET /questions/code-runner': () => ({ body: runner }),
      'POST /questions': () => ({ status: 201, body: { question: detail({ id: 9 }) } }),
      'GET /questions/9': () => ({ body: { question: detail({ id: 9 }) } }),
    });
    renderEditor('/questions/new');
    return calls;
  }

  it('asks for the story, the tests and the solution, not tables or task JSON', async () => {
    newCodeQuestion();
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText('Task kind'), 'code');
    expect(screen.queryByLabelText('task JSON')).toBeNull();
    const steps = within(screen.getByRole('navigation', { name: 'Steps' }));
    expect(steps.getAllByRole('button').map((b) => b.textContent)).toEqual([
      '✓StoryWhat the student reads and does',
      '✓TestsWhat each program is run on',
      '✓SolutionThe starter and the right program',
    ]);
  });

  it('edits the tests and saves them as the task, without tables', async () => {
    const calls = newCodeQuestion();
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Title'), 'Triple It');
    await user.selectOptions(screen.getByLabelText('Task kind'), 'code');
    await user.click(screen.getByRole('button', { name: /Tests/ }));
    await user.click(screen.getByRole('button', { name: 'Add test' }));
    await user.type(screen.getByLabelText('Test 3 input'), '7');
    expect(screen.queryByLabelText('Test 3 output')).toBeNull();
    // Test 2 takes its output from the solution instead of the written one.
    const fromSolution = screen.getAllByLabelText(/whatever the solution prints/);
    await user.click(fromSolution[1] as HTMLElement);
    expect(screen.queryByLabelText('Test 2 output')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Saved ✓');
    const body = calls.find((c) => c.method === 'POST')?.body as Record<string, unknown>;
    expect(body).toMatchObject({ schema_sql: '', reference_sql: '', data_gen: {} });
    expect(body.task).toMatchObject({
      kind: 'code',
      tests: [{ input: '3', output: '6', sample: true }, { input: '50' }, { input: '7' }],
      compare: 'lines',
    });
  });

  it('says plainly when saving cannot run the solution', async () => {
    newCodeQuestion();
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText('Task kind'), 'code');
    await user.click(screen.getByRole('button', { name: /Solution/ }));
    expect((await screen.findByRole('status')).textContent).toContain(
      'No code runner is set up (CODE_RUNNER_URL)',
    );
    expect(screen.getByLabelText('Solution code')).toBeTruthy();
    expect(screen.getByLabelText('Starter code')).toBeTruthy();
  });

  it('says what saving checks when the runner answers', async () => {
    newCodeQuestion({ configured: true, available: true });
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText('Task kind'), 'code');
    await user.click(screen.getByRole('button', { name: /Solution/ }));
    expect(await screen.findByText(/Saving runs the solution on five students/)).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
