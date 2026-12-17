// Maskwell's details, in one place.
export const site = {
  name: 'Maskwell',
  short: 'Maskwell',
  /** One sentence for search results and link previews. */
  description:
    'Maskwell creates a Fastmail masked email right in the sign-up form, in Safari on Mac, iPhone, and iPad. Coming soon to the App Store.',
  /** The public contact address. */
  email: 'support@maskwell.app',
  zone: 'America/New_York',
};

/** A plain sentence pointing visitors to email, for when a form can't send. */
export function direct(): string {
  return site.email ? `email <a href="mailto:${site.email}">${site.email}</a>.` : 'try again later.';
}
