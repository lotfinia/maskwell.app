# Handoff: maskwell.app

The marketing site for Maskwell, with its privacy policy, terms and OAuth client page. Read this first in a new session.

<!-- status:start -->
## Status (30 November 2026)

- **State:** maintenance. A static marketing site with the privacy and terms pages and the OAuth client page.
- **Live:** https://maskwell.app
- **In flight:** no open PRs.
- **Next:** nothing scheduled; revisit when Maskwell nears its App Store launch (L1).
- **Waiting on:** nothing.
- **Checks:** no CI. Open `index.html` locally, and load the live page after a merge.
<!-- status:end -->

## Key files

- `index.html`, `style.css`: the home page.
- `privacy/`, `terms/`: the legal pages.
- `oauth/`: the OAuth client page Fastmail sign-in uses.
- `CNAME`: the custom domain.
