import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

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

  it('keeps the bundled face small (the first-load budget is 8 MB)', () => {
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
