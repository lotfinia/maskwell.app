// Builds the site for Cloudflare. Wrangler runs it from the repository root through the `build.command`
// in ../../wrangler.jsonc, before `wrangler deploy` (production), `wrangler preview` (branch previews) and
// `wrangler dev` (npm run preview, locally).
// Branch builds include the dashed "Needs Maskwell" content notes, so the client
// can review gaps; main, and any build where the branch is unknown, builds the clean production site.
// Every build here sends the forms to the Worker's /api/enquiry (DEPLOYMENT.md, Phase 4). Only Cloudflare's
// production build gets the real Turnstile site key; branches and local builds get Turnstile's always-pass
// test key, which matches the test secret the Worker uses on every host that isn't production.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = (cmd, args, env = process.env) => {
  const r = spawnSync(cmd, args, { cwd: site, stdio: 'inherit', env });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

// Preview builds on Cloudflare start from a fresh clone with nothing installed.
if (!existsSync(join(site, 'node_modules', 'astro'))) run('npm', ['ci']);

// Public. Create the widget in Cloudflare (Turnstile), allowing the workers.dev host and the client's domain.
const TURNSTILE_SITE_KEY = 'REPLACE_WITH_TURNSTILE_SITE_KEY';
const TURNSTILE_TEST_SITE_KEY = '1x00000000000000000000AA'; // Turnstile's published key that always passes
const formsReady = !TURNSTILE_SITE_KEY.startsWith('REPLACE');

const branch = process.env.WORKERS_CI_BRANCH ?? '';
const production = branch === '' || branch === 'main';
const onCloudflare = process.env.WORKERS_CI === '1';
const env = { ...process.env };
if (!production) env.PUBLIC_SHOW_TODOS = 'true';

if (onCloudflare && production && !formsReady) {
  // Until the Turnstile widget exists, production's forms say they aren't connected and give the client's
  // email and phone, rather than posting to a check that can never pass.
  console.warn('No Turnstile site key in scripts/ci-build.mjs yet: production forms are switched off.');
  env.PUBLIC_FORM_ENDPOINT = '';
  env.PUBLIC_TURNSTILE_SITE_KEY = '';
} else {
  env.PUBLIC_FORM_ENDPOINT = '/api/enquiry';
  env.PUBLIC_TURNSTILE_SITE_KEY = onCloudflare && production ? TURNSTILE_SITE_KEY : TURNSTILE_TEST_SITE_KEY;
}

const key = env.PUBLIC_TURNSTILE_SITE_KEY;
console.log(`Building the ${production ? 'production' : `preview (${branch})`} site, Turnstile ${!key ? 'off' : key === TURNSTILE_TEST_SITE_KEY ? 'test' : 'live'} key`);
run('npx', ['astro', 'build'], env);
