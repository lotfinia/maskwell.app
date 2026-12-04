// The site's only server code (DEPLOYMENT.md, Phase 4). wrangler.jsonc sends /api/* here and every other
// request straight to the static files in site/dist, so the pages themselves stay static.
//
// POST /api/enquiry takes the site's forms (worker/fields.ts lists them). A browser that didn't run the
// site's script posts a form as a page load, with no Turnstile token, so it's sent straight to a page that says
// nothing was sent (/contact/not-sent/). Otherwise, in order, it checks the request,
// the rate limit, the honeypot, Turnstile and the fields; saves the enquiry to D1; then emails it, with Reply-To set
// to the visitor. Once the enquiry is saved, the visitor is told it was sent, even if the email fails: the enquiry
// is safe, and the failure is logged so it can be resent.
import { checkFields, isFormName, type FormName } from './fields.ts';
import { compose } from './email.ts';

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

// Logs carry no personal details: only the form, the enquiry's id and what happened.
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

/** The page the form was on, for the email, if the browser said and it's this site. */
function pageOf(request: Request, url: URL): string | undefined {
  const referer = request.headers.get('Referer');
  if (!referer) return undefined;
  try {
    const r = new URL(referer);
    return r.host === url.host ? `${r.origin}${r.pathname}` : undefined;
  } catch {
    return undefined;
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

async function enquiry(request: Request, env: WorkerEnv, url: URL): Promise<Response> {
  if (request.method !== 'POST') return json({ ok: false, error: 'method' }, 405, { Allow: 'POST' });
  // Without the script there's no Turnstile token, so this could never send. Nothing is read or saved.
  if (isPageLoad(request)) {
    log('enquiry.no-script');
    return new Response(null, { status: 303, headers: { Location: '/contact/not-sent/', 'Cache-Control': 'no-store' } });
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
        log('enquiry.rate-limited');
        return json({ ok: false, error: 'rate-limited' }, 429, { 'Retry-After': '60' });
      }
    } catch (err) {
      log('enquiry.rate-limit-error', { error: String(err) });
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
    log('enquiry.honeypot', { form });
    return json({ ok: true });
  }

  const production = isProductionHost(env, url.hostname);
  const secret = production ? env.TURNSTILE_SECRET : TURNSTILE_TEST_SECRET;
  if (!secret) {
    log('enquiry.no-turnstile-secret', { form });
    return json({ ok: false, error: 'not-configured' }, 503);
  }
  const token = text('cf-turnstile-response')[0];
  if (!token) return json({ ok: false, error: 'spam-check' }, 403);
  try {
    const check = await turnstilePasses(token, secret, form, url.hostname, production);
    if (!check.ok) {
      log('enquiry.turnstile-failed', { form, why: check.why });
      return json({ ok: false, error: 'spam-check' }, 403);
    }
  } catch (err) {
    log('enquiry.turnstile-error', { form, error: String(err) });
    return json({ ok: false, error: 'spam-check' }, 403);
  }

  const checked = checkFields(form, text);
  if (!checked.ok) return json({ ok: false, error: 'invalid', fields: checked.invalid }, 400);

  const id = crypto.randomUUID();
  const receivedAt = new Date();
  try {
    await env.DB.prepare('INSERT INTO enquiries (id, received_at, form, data) VALUES (?, ?, ?, ?)')
      .bind(id, receivedAt.toISOString(), form, JSON.stringify(checked.fields))
      .run();
  } catch (err) {
    log('enquiry.save-failed', { form, error: String(err) });
    return json({ ok: false, error: 'save' }, 500);
  }

  const to = production ? env.ENQUIRY_TO : env.TEST_INBOX;
  const { subject, text: body } = compose(form, checked.fields, { receivedAt, page: pageOf(request, url), test: !production });
  const visitor = { name: String(checked.fields.name), email: String(checked.fields.email) };
  let status = 'sent';
  let error: string | null = null;
  try {
    await env.EMAIL.send({ from: { name: 'Maskwell website', email: env.MAIL_FROM }, to, replyTo: visitor, subject, text: body });
  } catch (err) {
    status = 'failed';
    error = String(err).slice(0, 500);
  }
  try {
    await env.DB.prepare('UPDATE enquiries SET email_status = ?, email_error = ? WHERE id = ?').bind(status, error, id).run();
  } catch (err) {
    log('enquiry.status-not-saved', { id, error: String(err) });
  }
  log(status === 'sent' ? 'enquiry.sent' : 'enquiry.email-failed', { form, id, ...(error ? { error } : {}) });
  return json({ ok: true });
}

export default {
  async fetch(request, env, _ctx): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/enquiry' || url.pathname === '/api/enquiry/') return enquiry(request, env, url);
    if (url.pathname.startsWith('/api/')) return json({ ok: false, error: 'not-found' }, 404);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<WorkerEnv>;
