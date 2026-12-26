import { expect, test, type WebSocketRoute } from '@playwright/test';

/** A dropped connection is not the end of the game (docs/review/qa-audit.md, 9). */
test.describe('a dropped connection', () => {
  test('counts down and puts the player back in the game', async ({ page }) => {
    const sockets: WebSocketRoute[] = [];
    await page.routeWebSocket(/\/ws\/tutorial/, (ws) => {
      ws.connectToServer();
      sockets.push(ws);
    });
    await page.goto('/?tutorial');
    await expect(page.getByText(/^playing/)).toBeVisible();
    expect(sockets).toHaveLength(1);

    // What the server says when it restarts for an update.
    await sockets[0]?.close({ code: 1012, reason: 'Server restarting' });
    await expect(page.getByText(/Connection lost\. Back in the game in \d/)).toBeVisible();
    await expect.poll(() => sockets.length).toBe(2);
    await expect(page.getByText(/^playing/)).toBeVisible();
    await expect(page.getByText(/Connection lost/)).toHaveCount(0);
  });

  test('somebody the server turned away stays out, and is told why', async ({ page }) => {
    const sockets: WebSocketRoute[] = [];
    await page.routeWebSocket(/\/ws\/tutorial/, (ws) => {
      ws.connectToServer();
      sockets.push(ws);
    });
    await page.goto('/?tutorial');
    await expect(page.getByText(/^playing/)).toBeVisible();
    await sockets[0]?.close({ code: 4006, reason: 'Removed by the teacher' });
    await expect(page.getByText(/Disconnected: Removed by the teacher/)).toBeVisible();
    // Longer than the wait and the countdown together.
    await page.waitForTimeout(8000);
    expect(sockets).toHaveLength(1);
  });
});
