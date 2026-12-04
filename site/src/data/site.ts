// Maskwell's details, in one place.
export const site = {
  name: 'Maskwell',
  short: 'Maskwell',
  /** One sentence for search results and link previews. */
  description:
    'Maskwell creates a Fastmail masked email right in the sign-up form, in Safari on Mac, iPhone, and iPad. Coming soon to the App Store.',
  /** The public contact address. */
  email: 'support@maskwell.app',
  phone: '',
  tel: '',
  zone: 'America/New_York',
};

/** A plain sentence pointing visitors to email, for when a form can't send. */
export function direct(): string {
  const parts = [
    site.email && `email <a href="mailto:${site.email}">${site.email}</a>`,
    site.phone && site.tel && `call <a href="tel:${site.tel}">${site.phone}</a>`,
  ].filter(Boolean);
  return parts.length ? `${parts.join(' or ')}.` : 'try again later.';
}
