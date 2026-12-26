import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PALETTES } from '../../settings/palettes';

const SRC = join(__dirname, '../..');
const look = readFileSync(join(__dirname, 'look.css'), 'utf8');

function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return cssFiles(path);
    return name.endsWith('.css') ? [path] : [];
  });
}

describe('the game look (39.1)', () => {
  it('defines every --gx- token a stylesheet uses', () => {
    const defined = new Set([...look.matchAll(/(--gx-[a-z-]+)\s*:/g)].map((m) => m[1]));
    for (const file of cssFiles(SRC)) {
      for (const [, name] of readFileSync(file, 'utf8').matchAll(/var\((--gx-[a-z-]+)/g))
        expect(defined.has(name), `${name} in ${file}`).toBe(true);
    }
  });

  it('leaves no stylesheet with unbalanced brackets (a stray one drops the rule silently)', () => {
    for (const file of cssFiles(SRC)) {
      const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      const count = (ch: string) => css.split(ch).length - 1;
      expect(count('('), `( vs ) in ${file}`).toBe(count(')'));
      expect(count('{'), `{ vs } in ${file}`).toBe(count('}'));
    }
  });

  it('writes nothing smaller than 12 px, in a stylesheet or on the maps', () => {
    const maps = join(SRC, 'ui/minimap');
    const drawn = readdirSync(maps).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
    for (const file of [...cssFiles(SRC), ...drawn.map((f) => join(maps, f))]) {
      const text = readFileSync(file, 'utf8');
      // The size in `font-size: 0.75rem`, `font: 600 0.75rem/1.2 …` and ctx.font = `bold 12px …`.
      for (const [rule, size, unit] of text.matchAll(
        /font(?:-size)?\s*[:=][^;]*?([\d.]+)(px|rem)/g,
      ))
        expect(
          Number(size) * (unit === 'rem' ? 16 : 1),
          `${rule} in ${file}`,
        ).toBeGreaterThanOrEqual(12);
    }
  });

  it('falls back to the default palette, which the page never sets (39.2)', () => {
    // applyAccessibility() writes nothing for the default palette: these fallbacks are its colours.
    for (const key of ['good', 'bad', 'warn', 'info', 'accent', 'text', 'muted'] as const) {
      const m = look.match(new RegExp(`var\\(--c-${key}, (#[0-9a-f]{6})\\)`));
      expect(m?.[1], key).toBe(PALETTES.default[key]);
    }
  });

  it('keeps the bundled face small (it is in the first load)', () => {
    const fonts = join(__dirname, 'fonts');
    const bytes = readdirSync(fonts)
      .filter((f) => f.endsWith('.woff2'))
      .reduce((sum, f) => sum + statSync(join(fonts, f)).size, 0);
    expect(bytes).toBeGreaterThan(0);
    expect(bytes).toBeLessThan(64 * 1024);
    // Its licence travels with it.
    expect(readFileSync(join(fonts, 'OFL.txt'), 'utf8')).toContain('SIL OPEN FONT LICENSE');
  });

  it('is loaded by the page entry, so the menu, game, practice and assessment all get it', () => {
    expect(readFileSync(join(SRC, 'entry.ts'), 'utf8')).toContain("import './ui/style/look.css'");
  });
});
