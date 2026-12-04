// Composes the plain-text email the client receives for each enquiry (DEPLOYMENT.md, Phase 4).
// Pure, so worker/fields.test.ts can check it without the Workers runtime.
import { FORM_TITLES, SPECS, type FormName } from './fields.ts';

/** The client's own time zone: the email says when the enquiry arrived in their time. */
export const CLIENT_ZONE = 'America/New_York';

export type Composed = { subject: string; text: string };

const short = (v: string, max: number) => (v.length > max ? `${v.slice(0, max - 1).trimEnd()}…` : v);

export function compose(
  form: FormName,
  fields: Record<string, string | string[]>,
  opts: { receivedAt: Date; page?: string; test: boolean },
): Composed {
  const name = String(fields.name ?? '');
  const first = name.split(' ')[0] || name;

  let subject = short(`${FORM_TITLES[form]}: ${name}`, 140);
  if (opts.test) subject = `[Test] ${subject}`;

  const lines: string[] = [`A ${FORM_TITLES[form].toLowerCase()} from the website.`, ''];
  for (const [field, spec] of Object.entries(SPECS[form])) {
    const value = fields[field];
    if (value === undefined || spec.multiline) continue;
    lines.push(`${spec.label}: ${Array.isArray(value) ? value.join(', ') : value}`);
  }
  for (const [field, spec] of Object.entries(SPECS[form])) {
    const value = fields[field];
    if (value === undefined || !spec.multiline) continue;
    lines.push('', `${spec.label}:`, String(value));
  }

  const when = new Intl.DateTimeFormat('en-US', { timeZone: CLIENT_ZONE, year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(opts.receivedAt);
  lines.push('', `Received ${when}.`);
  if (opts.page) lines.push(`Sent from ${opts.page}`);
  lines.push(`Reply to this email to write straight back to ${first}.`);
  if (opts.test) lines.push('', 'This came from a preview or test copy of the site, not the live one.');

  return { subject, text: lines.join('\n') + '\n' };
}
