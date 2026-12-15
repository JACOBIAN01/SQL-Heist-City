import { describe, expect, it } from 'vitest';
import { renderCode } from './render';

describe('renderCode (52.4)', () => {
  it('fills {{name}} and leaves Python braces alone', () => {
    const code =
      'limit = {{limit}}\nname = "{{who}}"\nok = {{loud}}\nprint(f"{limit} {name}", {1, 2})';
    expect(renderCode(code, { limit: 45, who: 'Ada', loud: true })).toBe(
      'limit = 45\nname = "Ada"\nok = True\nprint(f"{limit} {name}", {1, 2})',
    );
  });

  it('refuses a name with no value', () => {
    expect(() => renderCode('{{nope}}', {})).toThrow('no value for placeholder {{nope}}');
  });
});
