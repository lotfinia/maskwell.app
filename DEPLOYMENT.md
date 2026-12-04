# Deployment plan: GitHub and Cloudflare Workers

The site deploys from GitHub to Cloudflare Workers: static files, plus one small Worker for the forms. Every branch gets a preview link; a merge to `main` deploys production. Mark each phase done here as it's finished.

## Phase 0: the domain and email (before anything else)

Maskwell's own domain, so this was a look rather than a full audit (3 December 2026):

- [x] **DNS** is hosted at Fastmail (`ns1/ns2.messagingengine.com`), and so is mail. DNSSEC is off (no DS record).
- [x] **The old site** is GitHub Pages from this repository's `main` (`CNAME` file, apex A records to 185.199.108–111.153, `www` CNAME to `lotfinia.github.io`). Its pages were ported unchanged, so there's nothing to back up or redirect beyond `/index.html`-style addresses, which Workers redirects to the slash form by itself.
- [ ] **Registrar:** not visible in `whois`. Note it here before Phase 5.
- [x] **Records Phase 5 must copy** (as found by `dig`; confirm against Fastmail → Settings → Domains before switching):
  - MX `@` and `*`: 10 `us1-smtp.messagingengine.com`, 20 `us2-smtp.messagingengine.com` (the wildcard is Fastmail's subdomain addressing).
  - TXT `@`: `v=spf1 include:spf.messagingengine.com ?all`
  - CNAME `fm1._domainkey`, `fm2._domainkey`, `fm3._domainkey` → `fmN.maskwell.app.dkim.fmhosted.com` (DNS only, never proxied).
  - TXT `_dmarc`: `v=DMARC1; p=none;`
  - SRV `_submission._tcp` (0 0 0 .), `_imaps._tcp` → imap.fastmail.com:993, `_jmap._tcp` → api.fastmail.com:443, `_caldavs._tcp` and `_carddavs._tcp` → d6585151.caldav/carddav.fastmail.com:443, `_autodiscover._tcp` → autodiscover.fastmail.com:443.
  - A `mail` → 103.168.172.65 (Fastmail's webmail redirect).
  - Not copied: the GitHub Pages A records and the `www` CNAME; the Worker replaces them.

## Phase 1: the repository

- [x] Repository: `lotfinia/maskwell.app` (the GitHub Pages repository, reused so its history stays). The Workers site is on the branch `workers-migration`; `main` keeps serving GitHub Pages until Phase 5.
- [x] `site/package-lock.json` committed (Cloudflare's preview builds run `npm ci`).
- [x] Pages ported from the static site with identical text; `style.css`, the icons and `og-icon.png` keep their design and addresses.
- [x] `oauth/client.json` served byte for byte at the same address, with the same `Access-Control-Allow-Origin: *` (`site/public/_headers`). `npm run check:oauth` fails the build if its hash changes.

## Phase 2: Cloudflare Workers

1. **Resources** (one-time, in the Cloudflare account that will host the site):
   - `npx wrangler d1 create maskwell-enquiries` and `npx wrangler d1 create maskwell-enquiries-preview`. Paste the ids into `wrangler.jsonc` (top level and `previews`) and `site/worker/preview-db.jsonc`, then run `npm run db:migrate` and `npm run db:migrate:preview` in `site/`.
   - The rate limiter's `namespace_id`s in `wrangler.jsonc` must be unique in the account.
2. **Workers Builds:** create the Worker `maskwell-site` from the GitHub repository.
   - Build command `npm ci && npm run build:ci`, root directory `site`, deploy command `npx wrangler deploy`.
   - Build watch paths: `site/*` and `wrangler.jsonc`, so documentation-only merges don't rebuild production.
   - Branch builds ignore those settings: they run `npx wrangler preview` from the repository root with nothing installed. That's why `wrangler.jsonc` sits at the root with its own `build.command`, and why `previews` repeats every binding (previews inherit none).
3. **Check:** open a pull request. Cloudflare comments with a preview link; the preview shows any "Needs Maskwell" notes, and production doesn't.

Preview URLs answer unknown paths with a bare "Not found"; production serves the 404 page.

## Phase 3: checks on every pull request

GitHub Actions (`.github/workflows/check.yml`) runs types, the Worker's tests, a dry-run Worker bundle, the production build, the OAuth client pin, the dev-note guard, the link check and the axe scan with the system set to light and to dark. Dependabot opens monthly update PRs. The check can't block a merge until `main` is protected.

## Phase 4: the forms

1. **Turnstile:** create a widget allowing `maskwell-site.bob-74c.workers.dev` and `maskwell.app`. Put its site key in `site/scripts/ci-build.mjs`. Until then production's forms say they aren't connected.
2. **The secret:** once the Worker has deployed with its bindings, `npx wrangler secret put TURNSTILE_SECRET`. In the dashboard, the type must be **Secret**, never Text, and ignore the "Update your Wrangler configuration" banner for it. Check secrets with `wrangler secret list`, never `wrangler versions view`, which prints plain variables in full.
3. **Email Service:** the sender, `enquiries@parallelleaf.dev`, must be on a domain onboarded for sending. Each recipient must be a verified destination address (free on Workers Free); unverified recipients, such as automatic replies to visitors, need Workers Paid. A newly registered sending domain can sit on a spam blocklist for about a day, so register one well ahead.
4. **Test:** send each form on a preview and on production. Enquiries land in D1 (`email_status` sent or failed) and in `support@maskwell.app`. Email Sending's activity log in the dashboard shows what happened after Cloudflare accepted a message.
5. **The client's inbox:** once they've clicked Cloudflare's verification link, set `ENQUIRY_TO` and add the address to `allowed_destination_addresses` (top level only: previews keep the test inbox).

## Phase 5: launch

`/oauth/client.json` is Maskwell's OAuth client ID: Fastmail fetches it during sign-in. It must answer 200, as JSON, with no redirect and no challenge, at every step below.

1. **Cloudflare zone:** add `maskwell.app` and recreate every record listed in Phase 0, all **DNS only** (grey cloud). Before going further, check each one against Cloudflare's assigned nameservers, for example `dig @<cloudflare-ns> MX maskwell.app`.
2. **Zone settings, before the nameservers change:** turn off Web Analytics/RUM automatic injection, and leave Bot Fight Mode off (or add a skip rule for `/oauth/*`). Either can break a privacy-policy promise or Fastmail's fetch of `client.json`.
3. **Nameservers:** change them at the registrar to Cloudflare's. DNSSEC is already off. While it propagates, GitHub Pages and the Worker serve the same pages, so no visitor sees a gap.
4. **Custom domain:** once the zone is active, attach `maskwell.app` to the Worker, and redirect `www` to it.
5. **Indexing:** set the build variable `PUBLIC_INDEXABLE=true` on production only, and redeploy. The live site is indexed today, so do this in the same sitting as step 4.
6. **Verify:** `curl -I https://maskwell.app/oauth/client.json` (200, `application/json`); a real Fastmail sign-in from the app; mail in and out of `support@maskwell.app`; DKIM passing on a sent message; `/privacy/index.html` redirects to `/privacy/`.
7. **Retire GitHub Pages:** turn Pages off for the repository and remove its custom domain.
8. **Search engines:** verify the domain in Google Search Console and Bing Webmaster Tools with DNS records, and submit the sitemap.

## Phase 6: after launch

- Keep the redirects for at least a year.
- Review counts, opening hours and other facts that age: put a reminder in the calendar.
