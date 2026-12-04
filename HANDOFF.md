# Handoff: where things stand (3 December 2026)

The website for Maskwell. Read this first in a new session, then the files it points to.

## Key files

| File | What it holds |
|---|---|
| `PRODUCT.md` | Product truth: audience, positioning, voice, and what must never be invented. It's the authority. |
| `DESIGN.md` | The design system as built (write it once there is one). |
| `DEPLOYMENT.md` | The deployment plan, Phases 0 to 6, with what's done. |
| `site/` | The Astro site. `site/README.md` lists the commands and where things live. |

## Where things stand

- **Live site:** still GitHub Pages from `main`, with DNS and mail at Fastmail.
- **Workers site:** on the branch `workers-migration` of `lotfinia/maskwell.app`. Not deployed to Cloudflare yet; will preview at https://maskwell-site.bob-74c.workers.dev (noindex until launch).
- **Phase 1 done (3 December 2026):** built from the client-site starter, with the home, privacy and terms pages ported word for word and Maskwell's own `style.css` (light and dark). The colour-scheme switch and the template's design system were removed. `oauth/client.json` is served unchanged and pinned by `npm run check:oauth`.

## Decisions already made (don't reopen without the user)

- Move from GitHub Pages to Cloudflare Workers, in the same repository.
- Add a waitlist form with a checklist of masked-email providers, Fastmail first.
- `oauth/client.json` stays byte-identical at the same address.

## Open items

- Waitlist decisions: double opt-in or not; Turnstile or a honeypot; how long to keep the list.
- The registrar for `maskwell.app` (needed for Phase 5).
- The test inbox in `wrangler.jsonc` is `support@maskwell.app`; it must be a verified Email Service destination, or be changed, before the forms are tested.
- The privacy policy needs the changes listed in the plan before the waitlist ships (website now collects data; Turnstile is a third-party script; hosting is Cloudflare).

## Next steps

1. Phase 2 of the plan: the waitlist form (`worker/fields.ts`, a form in the home page hero, the no-JavaScript page).
2. The privacy policy and homepage wording, in the same release as the form.
3. Cloudflare resources and Workers Builds (DEPLOYMENT.md, Phases 2 and 4), then the cutover (Phase 5).

## Working on it

- Make changes on a branch and open a pull request; Cloudflare comments with a preview link. Merge when it's green.
- Don't stack pull requests: deleting a merged base branch closes the PR built on it. If one must sit on another, retarget it to `main` before the base branch is deleted.
- `npm run check:all` in `site/` runs everything GitHub Actions does. If the "Check" job fails with "Chrome did not start", re-run it: the runner was slow.

## Suggested prompt for the next session

> Read HANDOFF.md, then PRODUCT.md and DEPLOYMENT.md. We're building Maskwell's website (Astro in site/, deployed to Cloudflare Workers). Pick up the next step, or the thing I name. Make changes on a branch with a preview link.
