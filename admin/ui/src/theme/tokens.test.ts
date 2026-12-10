import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(__dirname, '../styles.css'), 'utf8');

/** The custom properties declared in the first block that follows `selector`. */
function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`no block for ${selector}`);
  const open = css.indexOf('{', start);
  const body = css.slice(open + 1, css.indexOf('}', open));
  return Object.fromEntries(
    [...body.matchAll(/(--[a-z-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]),
  );
}

function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const light = tokens(':root {');
const dark = tokens(":root[data-theme='dark']");
const systemDark = tokens(':root:not([data-theme])');

describe('admin look tokens (39.10)', () => {
  for (const [name, t] of [
    ['light', light],
    ['dark', { ...light, ...dark }],
  ] as const) {
    it(`${name}: text, quiet text and status colours read on panels and the page (WCAG AA, 4.5:1)`, () => {
      for (const fg of ['--text', '--muted', '--accent', '--danger', '--ok', '--warn'])
        for (const bg of ['--panel', '--bg', '--subtle'])
          expect(contrast(t[fg], t[bg]), `${name} ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    });

    it(`${name}: a primary button's label reads on its fill`, () => {
      expect(contrast(t['--accent-text'], t['--accent-bg'])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t['--accent-text'], t['--accent-bg-hover'])).toBeGreaterThanOrEqual(4.5);
    });
  }

  it('sidebar text reads on the navy in both themes', () => {
    for (const nav of [light['--nav-bg'], dark['--nav-bg']]) {
      expect(contrast(light['--nav-text'], nav)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(light['--nav-heading'], nav)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('follows the OS dark setting with exactly the dark theme (one palette, no drift)', () => {
    expect(systemDark).toEqual(dark);
  });

  it('has the same token names in the light and dark themes', () => {
    for (const name of Object.keys(dark)) expect(light, name).toHaveProperty(name);
  });
});
