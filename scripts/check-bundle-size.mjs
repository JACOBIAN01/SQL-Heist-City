#!/usr/bin/env node
// Fails when the built client code outgrows its budget (docs/frontend.md:
// code < 2 MB gzipped; the whole first load, assets included, < 25 MB).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const BUDGET_BYTES = 2 * 1024 * 1024; // gzipped JS + CSS
const FIRST_LOAD_BYTES = 25 * 1024 * 1024; // code + every asset the game fetches
const dist = fileURLToPath(new URL('../client/dist', import.meta.url));
const publicDir = fileURLToPath(new URL('../client/public', import.meta.url));

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

let total = 0;
const rows = [];
for (const path of files(dist).filter((f) => /\.(js|css)$/.test(f))) {
  const gz = gzipSync(readFileSync(path)).length;
  total += gz;
  rows.push([path.slice(dist.length + 1), gz]);
}
rows.sort((a, b) => b[1] - a[1]);
const kb = (n) => `${(n / 1024).toFixed(1)} kB`;
for (const [name, gz] of rows) console.log(`${kb(gz).padStart(9)}  ${name}`);
console.log(`${kb(total).padStart(9)}  total gzipped code (budget ${kb(BUDGET_BYTES)})`);

// Assets: counted as stored (models and WebP barely compress). All of them are in the first load but
// those the game only asks for once play has started (docs/rules.md: the rest streams), and the
// plain figures, which stand in when the people cannot be loaded (entities/characterAssets.ts).
const STREAMED = [
  join(publicDir, 'characters/dressed/law/'),
  join(publicDir, 'characters/dressed/fine/'),
  join(publicDir, 'guns/'),
  join(publicDir, 'interior/surfaces/'),
  ...laterStrangers(),
];
/** Passers-by but the first few, read from the game's own list so that the two cannot drift apart. */
function laterStrangers() {
  const code = readFileSync(join(publicDir, '../src/entities/characterAssets.ts'), 'utf8');
  const list = /STREET = \[([^\]]+)\]/.exec(code)?.[1];
  const first = Number(/FIRST_STRANGERS = (\d+)/.exec(code)?.[1]);
  if (!list || !first) throw new Error('no list of passers-by in characterAssets.ts');
  return [...list.matchAll(/'([^']+)'/g)]
    .slice(first)
    .map(([, name]) => join(publicDir, `characters/street/${name}.glb`));
}
const STAND_INS = ['male.glb', 'female.glb', 'skin_male_light.webp', 'skin_female_light.webp'].map(
  (file) => join(publicDir, 'characters', file),
);
let assets = 0;
let streamed = 0;
let standIns = 0;
for (const path of files(publicDir)) {
  const { size } = statSync(path);
  if (STREAMED.some((dir) => path.startsWith(dir))) streamed += size;
  else if (STAND_INS.includes(path)) standIns += size;
  else assets += size;
}
const firstLoad = total + assets;
console.log(`${kb(assets).padStart(9)}  assets (client/public)`);
console.log(`${kb(streamed).padStart(9)}  fetched after play has started, not in the first load`);
console.log(
  `${kb(standIns).padStart(9)}  fetched only instead of the people, not in the first load`,
);
console.log(
  `${kb(firstLoad).padStart(9)}  first load, code + assets (budget ${kb(FIRST_LOAD_BYTES)})`,
);
let failed = false;
if (total > BUDGET_BYTES) {
  console.error('✗ client code is over budget');
  failed = true;
}
if (firstLoad > FIRST_LOAD_BYTES) {
  console.error('✗ first load is over budget');
  failed = true;
}
if (failed) process.exit(1);
