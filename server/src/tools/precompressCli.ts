import { precompress } from '../web/precompress';

// Image build step (Dockerfile): compressed copies of the game page's files for the web role.
//   node --import tsx server/src/tools/precompressCli.ts client/dist
const dir = process.argv[2];
if (!dir) {
  console.error('usage: precompressCli.ts <folder>');
  process.exit(2);
}
const r = await precompress(dir);
const mb = (n: number) => (n / 1e6).toFixed(2);
console.log(
  `precompressed ${r.files} files: ${mb(r.bytes)} MB, ${mb(r.brotliBytes)} MB as brotli (${dir})`,
);
