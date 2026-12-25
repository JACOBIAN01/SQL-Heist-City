import { expect, test } from '@playwright/test';
import { CONSENT_STATEMENTS, CONSENT_VERSION } from '@heist/shared';

const ADMIN = 'http://localhost:8081/api';
const headers = { 'x-heist-admin': '1' };
// The seeded admin from e2e/stack.mjs.
const E2E_ADMIN = { email: 'e2e-admin@school.test', password: 'e2e-only-not-a-real-secret' };

// A small window: fewer pixels for the processor to draw.
test.use({ viewport: { width: 800, height: 450 } });

// Phase 52.9: in a class, a Python question the teacher released earns its reward through the
// real pop-up, game server and a runner running Python (the stack's local stand-in, or the one
// CODE_RUNNER_URL names). A gun, because a student starts at full health and a heal is refused
// then; healing with Python is covered on the server in server/src/heist/PythonHeal.test.ts.
test('a student in a class solves a Python question in the pop-up and gets the gun', async ({
  page,
  request,
}) => {
  expect((await request.post(`${ADMIN}/auth/login`, { headers, data: E2E_ADMIN })).ok()).toBe(true);
  const { class: klass } = (await (
    await request.post(`${ADMIN}/classes`, { headers, data: { name: 'Python 9C' } })
  ).json()) as { class: { id: number; code: string } };
  await request.post(`${ADMIN}/classes/${klass.id}/consent`, {
    headers,
    data: { version: CONSENT_VERSION, accepted: CONSENT_STATEMENTS.map((s) => s.id) },
  });
  const { questions } = (await (await request.get(`${ADMIN}/questions`)).json()) as {
    questions: { id: number; slug: string }[];
  };
  const shout = questions.find((q) => q.slug === 'py-t1-shout');
  if (!shout) throw new Error('the Python question py-t1-shout is missing');
  const released = await request.put(`${ADMIN}/classes/${klass.id}/questions`, {
    headers,
    data: { links: [{ questionId: shout.id, usage: 'gun' }] },
  });
  expect(released.ok()).toBe(true);

  await page.goto('/');
  await page.getByPlaceholder('Test player name').fill('Py E2E');
  await page.getByRole('button', { name: 'Dev sign-in' }).click();
  await page.getByLabel('Class code').fill(klass.code);
  await page.getByRole('button', { name: 'Join class' }).click();
  await expect(page.getByText('Waiting for your teacher to start…')).toBeVisible();
  expect((await request.post(`${ADMIN}/classes/${klass.id}/live/start`, { headers })).ok()).toBe(
    true,
  );
  await expect(page.getByText(/^playing/)).toBeVisible({ timeout: 120_000 });

  await page.keyboard.press('Tab');
  await page.getByRole('menuitem', { name: 'SMG', exact: true }).click();
  const panel = page.getByRole('dialog', { name: 'SQL challenge' });
  await expect(panel).toContainText('Shout the Code Word');
  // How many times is this student's own value, in the statement.
  const times = Number(/capital letters, (\d+) times/.exec(await panel.innerText())?.[1]);
  expect(times).toBeGreaterThan(1);

  // The starter prints nothing: Run says so on the sample and grades nothing.
  const editor = panel.locator('.cm-content');
  await expect(editor).toContainText('word = input()');
  await panel.getByRole('button', { name: /^Run/ }).click();
  await expect(panel).toContainText('0 of 1 sample test passed');

  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.insertText(`word = input()\nprint(" ".join([word.upper()] * ${times}))\n`);
  // Run waits 1.5 s between presses, as in the game: press again until it is let through.
  await expect(async () => {
    await panel.getByRole('button', { name: /^Run/ }).click();
    await expect(panel).toContainText('1 of 1 sample test passed', { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await panel.getByRole('button', { name: /Submit/ }).click();
  await expect(page.getByText('Correct! SMG unlocked.')).toBeVisible();

  // The gun is the student's now: the task list says so.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('menuitem', { name: 'SMG You have it' })).toBeDisabled();
});
