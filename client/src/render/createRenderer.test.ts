import { describe, expect, it } from 'vitest';
import { hasWebGpu } from './createRenderer';

const answering = (adapter: { info?: { isFallbackAdapter?: boolean } } | null) => ({
  requestAdapter: () => Promise.resolve(adapter),
});

describe('hasWebGpu', () => {
  it('needs a browser that knows it and a graphics chip that answers', async () => {
    expect(await hasWebGpu(answering({ info: {} }))).toBe(true);
    expect(await hasWebGpu(answering({}))).toBe(true);
    expect(await hasWebGpu(answering(null))).toBe(false);
    expect(await hasWebGpu()).toBe(false); // this test's own browser has none
  });

  it('is no to a chip the processor imitates, and to one that fails', async () => {
    expect(await hasWebGpu(answering({ info: { isFallbackAdapter: true } }))).toBe(false);
    expect(await hasWebGpu({ requestAdapter: () => Promise.reject(new Error('lost')) })).toBe(
      false,
    );
  });
});
