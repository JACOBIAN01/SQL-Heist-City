import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import type { QuestionDetail } from '@heist/shared';
import { sampleQuestion } from '@heist/shared/fixtures';
import { createHttpServer } from '@heist/server/http/httpServer';
import { GameContent } from '@heist/server/content/GameContent';
import { startAdmin } from '../testing/harness';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c();
});

describe('admin → game hot reload', () => {
  it('a teacher edit reaches the game server without a restart', async () => {
    const secret = 'test-secret';
    // Game side: content held in memory + reload endpoint. Admin side: real admin app.
    const gameSide: { content?: GameContent } = {};
    const game = createHttpServer({
      now: () => 0,
      startedAt: 0,
      internalSecret: secret,
      onReload: () => gameSide.content?.reload(),
    });
    await new Promise<void>((done) => game.listen(0, '127.0.0.1', done));
    cleanups.push(() => new Promise((done) => game.close(() => done())));
    const url = `http://127.0.0.1:${(game.address() as AddressInfo).port}`;

    const h = await startAdmin({ gameServer: { url, secret } });
    cleanups.push(h.close);
    const content = await GameContent.from(h.db);
    gameSide.content = content;
    await h.loginAs('t@school.test');

    expect(content.questions.list({ enabled: true })).toHaveLength(0);
    const { id } = (
      await h.client.post<{ question: QuestionDetail }>('/api/questions', sampleQuestion)
    ).body.question;
    await h.admin.close(); // flushes the pending reload
    expect(content.questions.list({ enabled: true }).map((q) => q.id)).toEqual([id]);
  });

  it('a missing game server is logged, not fatal', async () => {
    const h = await startAdmin({ gameServer: { url: 'http://127.0.0.1:9', secret: 'x' } });
    cleanups.push(h.close);
    await h.loginAs('t@school.test');
    expect((await h.client.post('/api/questions', sampleQuestion)).status).toBe(201);
    await h.close();
    cleanups.pop();
    expect(h.errors.join('\n')).toMatch(/could not reach game server/);
  });
});
