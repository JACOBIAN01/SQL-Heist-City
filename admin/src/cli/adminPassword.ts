import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { ScryptPasswordHasher } from '../auth/PasswordHasher';

/**
 * Chooses the one-container deploy's admin password on this computer and writes only its hash to
 * server/src/allInOne/first-admin.json, which goes into the image (docs/deployment.md).
 *
 *   npm run admin:password [-- <email>]
 */
const MIN_LENGTH = 16; // the hash is public with the image, so it must survive offline guessing
const email = (process.argv[2] ?? 'admin@heist.local').trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('usage: npm run admin:password [-- <email>]');
  process.exit(1);
}
if (!process.stdin.isTTY) {
  console.error('Run this in a terminal: it asks for the password without showing it.');
  process.exit(1);
}

/** Asks without echoing what is typed. */
function askHidden(question: string): Promise<string> {
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const reader = createInterface({ input: process.stdin, output: silent, terminal: true });
  // Only now: the terminal stops echoing once the reader exists.
  process.stdout.write(question);
  return new Promise((resolve) => {
    reader.on('SIGINT', () => {
      process.stdout.write('\n');
      process.exit(130);
    });
    reader.question('', (answer) => {
      reader.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

console.log(`Admin account: ${email}`);
let password = await askHidden(
  `Password (at least ${MIN_LENGTH} characters, not shown; press Enter to have one made): `,
);
if (password === '') {
  password = randomBytes(18).toString('base64url');
  console.log(`\n  Your password:  ${password}\n\nSave it now: it is not stored anywhere.`);
} else {
  if (password.length < MIN_LENGTH || new Set(password).size < 8) {
    console.error(`Too easy to guess: use at least ${MIN_LENGTH} varied characters.`);
    process.exit(1);
  }
  if ((await askHidden('Again: ')) !== password) {
    console.error('The two passwords are different; nothing was changed.');
    process.exit(1);
  }
}

const file = fileURLToPath(
  new URL('../../../server/src/allInOne/first-admin.json', import.meta.url),
);
const passwordHash = await new ScryptPasswordHasher().hash(password);
writeFileSync(file, `${JSON.stringify({ email, passwordHash }, null, 2)}\n`);
console.log('Wrote server/src/allInOne/first-admin.json (the email and a hash, no password).');
