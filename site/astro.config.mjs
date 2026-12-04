// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// The client's real domain, even before launch: canonical links, the sitemap and check-links use it.
export default defineConfig({
  site: 'https://maskwell.app',
  trailingSlash: 'always',
  devToolbar: { enabled: false },
  // Left out of the sitemap: the 404 page, and the page the Worker shows when a form posts without JavaScript.
  integrations: [sitemap({ filter: (page) => !page.endsWith('/404/') && !page.endsWith('/waitlist/not-sent/') })],
});
