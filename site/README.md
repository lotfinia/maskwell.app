# Maskwell website

An Astro site, served by Cloudflare Workers as static files, with one small Worker for the forms. Deployment, phase by phase, is in `../DEPLOYMENT.md`; where things stand is in `../HANDOFF.md`.

## Commands (run in `site/`)

| Command | What it does |
| --- | --- |
| `npm run dev` | The dev server at http://localhost:4321. "Needs Maskwell" notes show. Forms say they aren't connected, because there's no Worker. |
| `npm run preview` | Builds and runs the site with the Worker (`wrangler dev`) at http://localhost:8787, so forms work. Run `npm run db:migrate:local` once first. Emails land in `.wrangler/tmp/email/`. |
| `npm run check:all` | Everything GitHub Actions runs: types, the Worker's tests, the production build, the OAuth client pin (`check:oauth`), the dev-note guard, the link check and the accessibility scan. |
| `npm run icons -- mark.png` | The icon set from a square logo mark. |
| `npm run db:migrate`, `db:migrate:preview` | Apply D1 migrations to the production and preview databases. |

## Where things live

- `src/data/site.ts`: the client's name, contact details and time zone. Leave a value empty until it's confirmed.
- `src/components/Todo.astro`: a "Needs Maskwell" note for content that doesn't exist yet. It shows in development and on previews only; `check:notes` fails if one reaches production.
- `src/components/ContactForm.astro` and `worker/fields.ts`: the contact form, and what the Worker accepts from it.
- `src/styles/style.css`: Maskwell's stylesheet, carried over from the GitHub Pages site; it follows the system's light or dark appearance.
- `worker/`: the forms Worker, its tests and the D1 migrations.
- `scripts/`: the build (`ci-build.mjs`) and the checks.

## Rules

- Nothing is indexable until launch: every page says noindex unless the production build sets `PUBLIC_INDEXABLE=true`.
- Only real content. Gaps are Todo notes, never made-up stand-ins.
- Work on a branch and open a pull request: Cloudflare builds a preview at `https://<branch>-maskwell-site.bob-74c.workers.dev` and GitHub runs the checks. Merge when both are green.
