// Maskwell's OAuth client ID is the URL https://maskwell.app/oauth/client.json, and Fastmail fetches that document
// during sign-in. If it changes shape or goes missing, sign-in breaks for every user, so the build must serve it
// byte for byte. Run after `npm run build`.
// Changing it on purpose (a new redirect URI or scope)? Update PINNED to the new hash in the same commit, and
// check the new document with Fastmail's sign-in before merging.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PINNED = 'ab2f5ab20f706a7dc89f0f6b8bada3bd4a2047f35553fca432017c8a3d5c6bd9';
const CLIENT_ID = 'https://maskwell.app/oauth/client.json';

const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'oauth', 'client.json');
if (!existsSync(file)) {
  console.error('dist/oauth/client.json is missing. Run `npm run build` first; if it still fails, the file left public/oauth/.');
  process.exit(1);
}
const bytes = readFileSync(file);
const problems = [];
const hash = createHash('sha256').update(bytes).digest('hex');
if (hash !== PINNED) problems.push(`its SHA-256 is ${hash}, not the pinned ${PINNED}`);
try {
  const doc = JSON.parse(bytes.toString('utf8'));
  if (doc.client_id !== CLIENT_ID) problems.push(`client_id is ${JSON.stringify(doc.client_id)}, not ${CLIENT_ID}`);
} catch (e) {
  problems.push(`it isn't valid JSON (${e.message})`);
}
if (problems.length) {
  console.error(`oauth/client.json changed: ${problems.join('; ')}.`);
  process.exit(1);
}
console.log('oauth/client.json matches the pinned OAuth client document.');
