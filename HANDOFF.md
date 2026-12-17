# Handoff: maskwell.app

The marketing site for Maskwell, with its waitlist, privacy policy, terms and OAuth client document. Read this first in a new session, then the files it points to.

<!-- status:start -->
## Status (17 December 2026)

- **State:** moving from GitHub Pages to Cloudflare Workers, with the waitlist and the new editorial visual direction + accessibility fixes on branch `redesign-editorial` (branched from `workers-migration`).
- **Live:** https://maskwell.app (still GitHub Pages, from `main`).
- **In flight:** `workers-migration` is pushed; `redesign-editorial` builds on it locally with the updated warm paper/ink design system, interactive Safari hero preview, editorial feature bands, and WCAG 2.2 waitlist form fixes. **Merging either branch into `main` takes the live site down** until GitHub Pages serves from another branch or the DNS cutover is done.
- **Next:** review `redesign-editorial`, move GitHub Pages to its own branch, connect Workers Builds, create the Turnstile widget, then the cutover (DEPLOYMENT.md, Phases 2, 4 and 5).
- **Waiting on:** the owner, for the registrar of `maskwell.app`, Workers Builds and Turnstile.
- **Checks:** `npm run check:all` in `site/`; GitHub Actions runs the same on pull requests.
<!-- status:end -->

## Key files

| File | What it holds |
|---|---|
| `PRODUCT.md` | Product truth: audience, positioning, voice, and what must never be invented. It's the authority. |
| `DESIGN.md` | The design system as built (write it once there is one). |
| `DEPLOYMENT.md` | The deployment plan, Phases 0 to 6, with what's done. |
| `site/` | The Astro site. `site/README.md` lists the commands and where things live. |

## Where things stand

- **Live site:** still GitHub Pages from `main`, with DNS and mail at Fastmail.
- **Workers site:** on the branch `workers-migration` of `lotfinia/maskwell.app`. Not deployed to Cloudflare yet; it will be at https://maskwell-site.bob-74c.workers.dev (noindex until launch).
- **Phase 1 done (3 December 2026):** built from the client-site starter, with the home, privacy and terms pages ported word for word and Maskwell's own `style.css` (light and dark). The colour-scheme switch and the template's design system were removed. `oauth/client.json` is served unchanged and pinned by `npm run check:oauth`.
- **Phase 2 done (4 December 2026):** the waitlist form (`#waitlist` on the home page, with a "Join the waitlist" button in the hero) saves one row per address to D1 and emails no one. Turnstile loads only once someone starts using the form. The privacy policy and the "Private by design" card are updated to match. Tested locally end to end: signup saved, resubmitting updates the same row, the no-JavaScript fallback saves nothing.
- **Databases created (13 December 2026):** D1 `maskwell-waitlist` and `maskwell-waitlist-preview` (eastern North America), both migrated and empty.

## Decisions already made (don't reopen without the user)

- Move from GitHub Pages to Cloudflare Workers, in the same repository.
- Add a waitlist form with a checklist of masked-email providers, Fastmail first.
- `oauth/client.json` stays byte-identical at the same address.
- Waitlist: save only (no confirmation email, no email to us per signup); Turnstile on the form only; the list is deleted within 90 days of the launch email.
- Workers invocation logs are off; the Worker logs event names only, never an address.

## Open items

- GitHub Pages needs its own branch before `workers-migration` can merge (DEPLOYMENT.md, Phase 2).
- Rate-limiter ids 1003 and 1004 don't clash with any project on the owner's Mac; the Cloudflare account itself hasn't been checked.
- The registrar for `maskwell.app` (needed for Phase 5).
- The privacy policy's "Last updated" says December 4, 2026; set it to the day this merges.

## Next steps

1. Move GitHub Pages to its own branch, then connect Workers Builds and create the Turnstile widget (DEPLOYMENT.md, Phases 2 and 4).
2. The cutover (Phase 5).

## Working on it

- Make changes on a branch and open a pull request; Cloudflare comments with a preview link. Merge when it's green.
- Don't stack pull requests: deleting a merged base branch closes the PR built on it. If one must sit on another, retarget it to `main` before the base branch is deleted.
- `npm run check:all` in `site/` runs everything GitHub Actions does. If the "Check" job fails with "Chrome did not start", re-run it: the runner was slow.

## Suggested prompt for the next session

> Read HANDOFF.md, then PRODUCT.md and DEPLOYMENT.md. We're building Maskwell's website (Astro in site/, deployed to Cloudflare Workers). Pick up the next step, or the thing I name. Make changes on a branch with a preview link.
