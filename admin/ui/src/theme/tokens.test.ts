import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(__dirname, '../styles.css'), 'utf8');

type Tokens = Readonly<Record<string, string>>;

/** The custom properties declared in the first block that follows `selector`. */
function tokens(selector: string): Tokens {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`no block for ${selector}`);
  const open = css.indexOf('{', start);
  const body = css.slice(open + 1, css.indexOf('}', open));
  return Object.fromEntries(
    [...body.matchAll(/(--[a-z-]+):\s*([^;]+);/g)].map((m) => [m[1] ?? '', (m[2] ?? '').trim()]),
  );
}

function get(t: Tokens, name: string): string {
  const value = t[name];
  if (value === undefined) throw new Error(`${name} is not defined`);
  return value;
}

function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const channel = (shift: number) => {
    const s = ((n >> shift) & 255) / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
}

function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const light = tokens(':root {');
const dark = tokens(":root[data-theme='dark']");
const systemDark = tokens(':root:not([data-theme])');

describe('console look tokens (39.10, 50.1)', () => {
  for (const [name, t] of [
    ['light', light],
    ['dark', { ...light, ...dark }],
  ] as const) {
    it(`${name}: text, quiet text and status colours read on panels and the page (WCAG AA, 4.5:1)`, () => {
      for (const fg of ['--text', '--muted', '--accent', '--danger', '--ok', '--warn'])
        for (const bg of ['--panel', '--bg', '--subtle'])
          expect(contrast(get(t, fg), get(t, bg)), `${name} ${fg} on ${bg}`).toBeGreaterThanOrEqual(
            4.5,
          );
    });

    it(`${name}: a primary button's label reads on its fill`, () => {
      const label = get(t, '--accent-text');
      expect(contrast(label, get(t, '--accent-bg'))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(label, get(t, '--accent-bg-hover'))).toBeGreaterThanOrEqual(4.5);
    });
  }

  it('text on the night cards reads in both themes (50.2)', () => {
    for (const night of [
      get(light, '--night'),
      get(dark, '--night'),
      get(light, '--night-raised'),
    ]) {
      expect(contrast(get(light, '--night-text'), night)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(get(light, '--night-muted'), night)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('what needs a teacher (amber) reads on panels in both themes (50.1)', () => {
    for (const t of [light, { ...light, ...dark }])
      for (const bg of ['--panel', '--bg'])
        expect(contrast(get(t, '--attention'), get(t, bg))).toBeGreaterThanOrEqual(4.5);
  });

  it('follows the OS dark setting with exactly the dark theme (one palette, no drift)', () => {
    expect(systemDark).toEqual(dark);
  });

  it('has the same token names in the light and dark themes', () => {
    for (const name of Object.keys(dark)) expect(light, name).toHaveProperty(name);
  });
});
