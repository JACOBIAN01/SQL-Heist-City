// The wardrobe's small portraits of the people you can be: head and shoulders, from the game's own
// preview page, so a picture never shows somebody the game draws differently.
// Needs `npm run dev:client`. Usage: node portraits.mjs
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const { chromium } = createRequire(new URL('../../package.json', import.meta.url))(
  '@playwright/test',
);
/**
 * As the game's list of people (shared/src/config/progression.ts) and in its order, each with where
 * their picture begins (px from the top): just above the hair.
 */
const PEOPLE = { hoodie: 84, denim: 84, jacket: 78, leather: 104, cardigan: 104, blonde: 100 };
const PAGE = 'http://localhost:5173/character.html?people=dressed&strip=1&zoom=12&at=0.5&who=';
/** Twice the size it is shown at, for sharp screens. */
const SIZE = 192;
const out = fileURLToPath(
  new URL('../../client/public/characters/dressed/portraits/', import.meta.url),
);

await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 600, height: 600 }, deviceScaleFactor: 3 });
for (const [i, [who, y]] of Object.entries(PEOPLE).entries()) {
  await page.goto(PAGE + i);
  await page.waitForFunction(`document.title === 'ready'`);
  const picture = await page.screenshot({ clip: { x: 236, y, width: 128, height: 128 } });
  const { size } = await sharp(picture)
    .resize(SIZE)
    .webp({ quality: 80 })
    .toFile(`${out}${who}.webp`);
  console.log(who, size);
}
await browser.close();
