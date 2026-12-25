#!/usr/bin/env node
/* global window */
// Photographs and times the views the look of the game is judged by (Phase 53.2).
//   npm run look -- --out <folder> [--url http://localhost:5173] [--views street,night] [--query sharp=2]
// Needs the client running (`npm run dev:client`); no game server. Draws on this computer's own
// graphics chip, so compare runs from one machine only.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';

const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    url: { type: 'string', default: 'http://localhost:5173' },
    views: {
      type: 'string',
      default:
        'street,junction,golden,lowsun,traffic,cars,shops,night,storm,wetnight,lobby,hill,pier',
    },
    query: { type: 'string', default: '' },
    frames: { type: 'string', default: '60' },
    settle: { type: 'string', default: '1500' },
    scale: { type: 'string', default: '2' },
  },
});
if (!values.out) throw new Error('--out <folder> says where the pictures go');
mkdirSync(values.out, { recursive: true });

const browser = await chromium.launch({
  channel: 'chromium', // the full browser, which can use the graphics chip without a window
  args: ['--enable-gpu', '--use-angle=metal', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'],
});
const rows = [];
try {
  for (const view of values.views.split(',')) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: Number(values.scale),
    });
    // Nobody else is there, and the dev server must not reload the page halfway through.
    await page.routeWebSocket(/./, () => {});
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
    page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
    // The game goes on without a part that did not load; a picture of it is worth nothing.
    page.on('console', (m) => /unavailable/.test(m.text()) && errors.push(m.text().slice(0, 300)));
    page.on('crash', () => errors.push('the page crashed'));
    page.on('pageerror', (e) => errors.push(String(e.stack ?? e).slice(0, 900)));
    await page.goto(`${values.url}/?play&view=${view}&mute&${values.query}`);
    await page.waitForFunction(() => '__time' in window, undefined, { timeout: 60_000 });
    await page.waitForLoadState('networkidle'); // the kit, the cars and the banks arrive
    await page.waitForSelector('.loading-view', { state: 'detached', timeout: 60_000 });
    await page.waitForTimeout(Number(values.settle));
    const cost = await page.evaluate(async (n) => {
      const c = await window.__time(n);
      const { render } = window.__renderer.info;
      return {
        ...c,
        calls: render.drawCalls ?? render.calls,
        kTris: Math.round(render.triangles / 1000),
      };
    }, Number(values.frames));
    await page.screenshot({ path: join(values.out, `${view}.jpg`), type: 'jpeg', quality: 88 });
    const seen = [...new Set(errors)].filter(
      // No account server and no page icon here; a missing file of the game's own is reported with its address.
      (e) => !/ERR_CONNECTION_REFUSED|^Failed to load resource/.test(e),
    );
    rows.push({ view, ...cost, errors: seen.length });
    for (const e of seen.slice(0, 4)) console.error(`  ${view}: ${e}`);
    await page.close();
  }
} finally {
  await browser.close();
}
console.table(rows);
writeFileSync(join(values.out, 'cost.json'), `${JSON.stringify(rows, null, 2)}\n`);
