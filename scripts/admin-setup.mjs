// Creates the admin settings for payments, on your own computer. Nothing is saved to disk.
// Usage: npm run admin:setup
// Then paste the three lines into Vercel: Project, Settings, Environment Variables.
import fs from 'node:fs';
import vm from 'node:vm';
import readline from 'node:readline';
import { hashPassword } from '../lib/password.js';
import { randomBase32 } from '../lib/totp.js';
import { randomBytes, b64url } from '../lib/crypto-util.js';

// The site's own QR generator (a browser script), run in a small sandbox.
const sandbox = { Buffer, TextEncoder };
vm.runInNewContext(fs.readFileSync(new URL('../public/assets/js/qr.js', import.meta.url), 'utf8'), sandbox);
const { RatoQR } = sandbox;
const MIN_LENGTH = 12;

// One reader for both questions (lines are queued, so piped input works too).
// When typing in a terminal, the letters are not shown.
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
if (process.stdin.isTTY) rl._writeToOutput = () => {};
const lines = rl[Symbol.asyncIterator]();
async function ask(question) {
  process.stdout.write(question);
  const { value } = await lines.next();
  if (process.stdin.isTTY) process.stdout.write('\n');
  return value || '';
}

// Draws a QR code with blocks, two characters per module, with a white border.
function drawQR(text) {
  const qr = RatoQR.encode(text), border = 4, lines = [];
  for (let y = -border; y < qr.size + border; y++) {
    let line = '';
    for (let x = -border; x < qr.size + border; x++) {
      const dark = x >= 0 && y >= 0 && x < qr.size && y < qr.size && qr.get(x, y);
      line += dark ? '  ' : '██';
    }
    lines.push(line);
  }
  return lines.join('\n');
}

const password = await ask('New admin password (at least ' + MIN_LENGTH + ' characters): ');
if (password.length < MIN_LENGTH) { console.error('That password is too short.'); process.exit(1); }
if ((await ask('Type it again: ')) !== password) { console.error('The two passwords are different.'); process.exit(1); }
rl.close();

const secret = randomBase32();
const uri = 'otpauth://totp/Rato%20Panda%20Admin?secret=' + secret + '&issuer=Rato%20Panda';

console.log('\nScan this with your authenticator app (Google Authenticator, Microsoft Authenticator or similar):\n');
console.log(drawQR(uri));
console.log('\nOr type this key into the app: ' + secret.replace(/(.{4})/g, '$1 ').trim());
console.log('\nPaste these three settings into Vercel (keep them secret, never put them in the code):\n');
console.log('ADMIN_PASSWORD_HASH=' + (await hashPassword(password)));
console.log('ADMIN_TOTP_SECRET=' + secret);
console.log('SESSION_SECRET=' + b64url(randomBytes(32)));
