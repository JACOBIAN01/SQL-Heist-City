// How long a first visit takes: every shader gets a new number, so no store of the browser or the
// graphics driver knows it. Needs the client running and a graphics chip; run it alone.
// usage: node e2e/first-visit.mjs [--url http://localhost:5173] [--seconds 28] [--warm] [--shaders]
/* global window, document, requestAnimationFrame, GPUDevice */
import { chromium } from '@playwright/test';

const option = (name, or) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? or : process.argv[i + 1];
};
const url = option('url', 'http://localhost:5173');
const seconds = Number(option('seconds', 28));
const warm = process.argv.includes('--warm');

const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--enable-gpu', '--use-angle=metal', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
});
await page.addInitScript((known) => {
  const seen = (window.firstVisit = { open: 0, frames: [], shaders: [] });
  let last = performance.now();
  let covered = false;
  const frame = (now) => {
    seen.frames.push([now, now - last]);
    last = now;
    const cover = !!document.querySelector('.loading-view');
    if (covered && !cover) seen.open ||= now;
    covered ||= cover;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  const device = GPUDevice.prototype;
  const seed = (Math.random() + 1).toFixed(9);
  const module = device.createShaderModule;
  device.createShaderModule = function (d) {
    const code = known
      ? d.code
      : `${d.code.replace(
          /(@(?:fragment|vertex)[\s\S]*?\)\s*(?:->[^{]*)?\{)/,
          `$1\nnovel = novel * ${seed} + 1.0;\nif (novel > 1e30) { novel = 0.0; }\n`,
        )}\nvar<private> novel : f32 = ${seed};\n`;
    return module.call(this, { ...d, code });
  };
  const make = device.createRenderPipelineAsync;
  device.createRenderPipelineAsync = function (d) {
    const from = performance.now();
    const { label } = d;
    const made = make.call(this, d);
    made.then(() => seen.shaders.push([label, from, performance.now()]));
    return made;
  };
}, warm);
// The dev server reloads the page when a file is touched, which would start the visit again.
await page.routeWebSocket(
  () => true,
  () => {},
);
page.on('pageerror', (e) => console.log('page error:', String(e).slice(0, 300)));
await page.goto(`${url}/?play&view=golden&mute&server=9`);
await page.waitForTimeout(seconds * 1000);
const { open, frames, shaders } = await page.evaluate(() => window.firstVisit);
await browser.close();

const s = (ms) => `${(ms / 1000).toFixed(1)} s`;
const worst = (list) => Math.max(0, ...list.map((f) => f[1]));
console.log(warm ? 'A later visit' : 'A first visit');
console.log('  the city opens after', open ? s(open) : 'more than the time given');
console.log('  worst freeze before that', s(worst(frames.filter((f) => !open || f[0] <= open))));
console.log('  worst freeze after that', s(worst(frames.filter((f) => open && f[0] > open))));
console.log(
  '  shaders',
  shaders.length,
  'the last ready after',
  s(Math.max(...shaders.map((x) => x[2]))),
);
if (process.argv.includes('--shaders'))
  for (const [label, from, to] of shaders) console.log(`  ${s(from)}  ${s(to - from)}  ${label}`);
