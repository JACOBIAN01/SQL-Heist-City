import { describe, expect, it } from 'vitest';
import { PictureQueue } from './PictureQueue';

describe('PictureQueue', () => {
  /** A chip that finishes a picture when told to. */
  function made() {
    const ends: { ok: () => void; fail: () => void }[] = [];
    const queue = new PictureQueue(
      () => new Promise<void>((ok, fail) => ends.push({ ok, fail: () => fail(new Error('lost')) })),
    );
    return { queue, ends };
  }

  it('lets two pictures wait, and a third only once one is finished', async () => {
    const { queue, ends } = made();
    expect(queue.full(0)).toBe(false);
    queue.sent(0);
    expect(queue.full(16)).toBe(false);
    queue.sent(16);
    expect(queue.full(33)).toBe(true);
    ends[0]?.ok();
    await Promise.resolve();
    expect(queue.full(50)).toBe(false);
  });

  it('goes on before walking is lost if the chip takes very long', () => {
    const { queue } = made();
    queue.sent(0);
    queue.sent(16);
    expect(queue.full(90)).toBe(true);
    expect(queue.full(97)).toBe(false);
  });

  it('counts a picture that failed as done', async () => {
    const { queue, ends } = made();
    queue.sent(0);
    queue.sent(16);
    ends[0]?.fail();
    await Promise.resolve();
    expect(queue.full(33)).toBe(false);
  });
});
