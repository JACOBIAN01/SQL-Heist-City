import { describe, expect, it } from 'vitest';
import { OutputCache } from './OutputCache';

describe('OutputCache (52.4)', () => {
  it('keys by language, solution and input', () => {
    const k = OutputCache.key('python', 'print(1)', '3');
    expect(k).toBe(OutputCache.key('python', 'print(1)', '3'));
    expect(k).not.toBe(OutputCache.key('python', 'print(1)', '4'));
    expect(k).not.toBe(OutputCache.key('python', 'print(2)', '3'));
    // The separator keeps "ab"+"c" apart from "a"+"bc".
    expect(OutputCache.key('python', 'ab', 'c')).not.toBe(OutputCache.key('python', 'a', 'bc'));
  });

  it('forgets the least recently used entry when full', () => {
    const cache = new OutputCache(2);
    cache.set('a', '1');
    cache.set('b', '2');
    cache.get('a');
    cache.set('c', '3');
    expect([cache.get('a'), cache.get('b'), cache.get('c')]).toEqual(['1', undefined, '3']);
    expect(cache.size).toBe(2);
  });
});
