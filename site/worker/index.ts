// The site's only server code. wrangler.jsonc sends /api/* here and every other request straight to the static
// files in site/dist, so the pages themselves stay static.
//
// POST /api/waitlist takes the waitlist form (worker/fields.ts). A browser that didn't run the site's script posts
// it as a page load, with no Turnstile token, so it's sent straight to a page that says nothing was saved
// (/waitlist/not-sent/). Otherwise, in order, it checks the request, the rate limit, the honeypot, Turnstile and the
// fields, then saves the signup to D1. It sends no email to anyone.
//
// The answer is the same whether or not the address was already on the list, so the form can't be used to find
// out who has signed up.
import { checkFields, emailKey, isFormName, type FormName } from './fields.ts';

type WorkerEnv = Env & {
  /** Runtime secret on the production Worker, set with `wrangler secret put TURNSTILE_SECRET`. */
  TURNSTILE_SECRET?: string;
};

// Turnstile's published test secret, which always passes. Used on every host that isn't production, alongside
// the test site key that site/scripts/ci-build.mjs builds into branch and local builds.
const TURNSTILE_TEST_SECRET = '1x0000000000000000000000000000000AA';
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const MAX_BODY = 32 * 1024;

const json = (body: Record<string, unknown>, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });

// Logs carry no personal details: never the address or the answers, only the form and what happened.
const log = (event: string, detail: Record<string, unknown> = {}) => console.log(JSON.stringify({ event, ...detail }));

const isProductionHost = (env: WorkerEnv, hostname: string) =>
  env.PRODUCTION_HOSTS.split(',').map((h) => h.trim().toLowerCase()).includes(hostname.toLowerCase());

function sameOrigin(request: Request, url: URL): boolean {
  const origin = request.headers.get('Origin');
  if (!origin) return false;
  try {
    return new URL(origin).host === url.host;
  } catch {
    return false;
  }
}

async function turnstilePasses(token: string, secret: string, form: FormName, hostname: string, production: boolean) {
  const body = new FormData();
  body.set('secret', secret);
  body.set('response', token);
  // No `remoteip`: it's optional, and leaving it out keeps the Privacy page's promise that the site never
  // looks up a visitor's IP address.
  const res = await fetch(SITEVERIFY, { method: 'POST', body, signal: AbortSignal.timeout(8000) });
  const out = (await res.json()) as { success?: boolean; action?: string; hostname?: string; 'error-codes'?: string[] };
  if (!out.success) return { ok: false, why: (out['error-codes'] ?? []).join(',') || 'failed' };
  // The test keys report their own action and hostname, so these only bind on production.
  if (production && out.action !== form) return { ok: false, why: `action ${out.action}` };
  if (production && out.hostname && out.hostname !== hostname) return { ok: false, why: 'hostname' };
  return { ok: true, why: '' };
}

/** A form posted as a page load (no site.ts), rather than by the page's own fetch, which asks for JSON. */
function isPageLoad(request: Request): boolean {
  const mode = request.headers.get('Sec-Fetch-Mode');
  if (mode) return mode === 'navigate';
  return /text\/html/i.test(request.headers.get('Accept') ?? '');
}

async function signup(request: Request, env: WorkerEnv, url: URL): Promise<Response> {
  if (request.method !== 'POST') return json({ ok: false, error: 'method' }, 405, { Allow: 'POST' });
  // Without the script there's no Turnstile token, so this could never send. Nothing is read or saved.
  if (isPageLoad(request)) {
    log('waitlist.no-script');
    return new Response(null, { status: 303, headers: { Location: '/waitlist/not-sent/', 'Cache-Control': 'no-store' } });
  }
  if (!sameOrigin(request, url)) return json({ ok: false, error: 'origin' }, 403);

  const length = Number(request.headers.get('Content-Length'));
  if (!length) return json({ ok: false, error: 'length' }, 411);
  if (length > MAX_BODY) return json({ ok: false, error: 'too-large' }, 413);
  const type = request.headers.get('Content-Type') ?? '';
  if (!/^(multipart\/form-data|application\/x-www-form-urlencoded)/i.test(type)) return json({ ok: false, error: 'type' }, 415);

  // A short-lived counter keyed by IP address; the address isn't stored anywhere.
  if (env.LIMIT) {
    try {
      const { success } = await env.LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'unknown' });
      if (!success) {
        log('waitlist.rate-limited');
        return json({ ok: false, error: 'rate-limited' }, 429, { 'Retry-After': '60' });
      }
    } catch (err) {
      log('waitlist.rate-limit-error', { error: String(err) });
    }
  }

  let data: FormData;
  try {
    data = await request.formData();
  } catch {
    return json({ ok: false, error: 'body' }, 400);
  }
  const text = (name: string) => data.getAll(name).filter((v): v is string => typeof v === 'string');

  const form = text('form')[0];
  if (!isFormName(form)) return json({ ok: false, error: 'form' }, 400);

  // People never see this field; anything that fills it in is a bot. Say "sent" and drop it.
  if (text('website').some((v) => v.trim())) {
    log('waitlist.honeypot', { form });
    return json({ ok: true });
  }

  const production = isProductionHost(env, url.hostname);
  const secret = production ? env.TURNSTILE_SECRET : TURNSTILE_TEST_SECRET;
  if (!secret) {
    log('waitlist.no-turnstile-secret', { form });
    return json({ ok: false, error: 'not-configured' }, 503);
  }
  const token = text('cf-turnstile-response')[0];
  if (!token) return json({ ok: false, error: 'spam-check' }, 403);
  try {
    const check = await turnstilePasses(token, secret, form, url.hostname, production);
    if (!check.ok) {
      log('waitlist.turnstile-failed', { form, why: check.why });
      return json({ ok: false, error: 'spam-check' }, 403);
    }
  } catch (err) {
    log('waitlist.turnstile-error', { form, error: String(err) });
    return json({ ok: false, error: 'spam-check' }, 403);
  }

  const checked = checkFields(form, text);
  if (!checked.ok) return json({ ok: false, error: 'invalid', fields: checked.invalid }, 400);

  const now = new Date().toISOString();
  const providers = JSON.stringify(checked.fields.providers ?? []);
  const other = typeof checked.fields.other === 'string' ? checked.fields.other : null;
  try {
    await env.DB.prepare(
      `INSERT INTO waitlist (email, providers, other, joined_at, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (email) DO UPDATE SET providers = excluded.providers, other = excluded.other, updated_at = excluded.updated_at`,
    )
      .bind(emailKey(String(checked.fields.email)), providers, other, now, now)
      .run();
  } catch (err) {
    log('waitlist.save-failed', { form, error: String(err) });
    return json({ ok: false, error: 'save' }, 500);
  }
  log('waitlist.saved', { form });
  return json({ ok: true });
}

export default {
  async fetch(request, env, _ctx): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/waitlist' || url.pathname === '/api/waitlist/') return signup(request, env, url);
    if (url.pathname.startsWith('/api/')) return json({ ok: false, error: 'not-found' }, 404);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<WorkerEnv>;
