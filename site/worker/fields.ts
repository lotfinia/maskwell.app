// What each form may send, and how the Worker cleans it.
// Pure functions only, so `node --test` can run worker/fields.test.ts without the Workers runtime.
//
// To add a form: add its name to FORMS and its fields to SPECS, then build it like
// src/components/WaitlistForm.astro (a hidden `form` input with the name, and <FormGuard action="..." />).

export const FORMS = ['waitlist'] as const;
export type FormName = (typeof FORMS)[number];
export const isFormName = (v: unknown): v is FormName => typeof v === 'string' && (FORMS as readonly string[]).includes(v);

/**
 * The masked-email services the waitlist asks about, in the order the form shows them. Fastmail comes first
 * because it's the one Maskwell works with today. The ids are what D1 stores: never rename one, only add.
 */
export const PROVIDERS = [
  { id: 'fastmail', label: 'Fastmail Masked Email' },
  { id: 'icloud', label: 'iCloud+ Hide My Email' },
  { id: 'duckduckgo', label: 'DuckDuckGo Email Protection' },
  { id: 'firefox-relay', label: 'Firefox Relay' },
  { id: 'simplelogin', label: 'SimpleLogin' },
  { id: 'proton-pass', label: 'Proton Pass aliases' },
  { id: 'addy', label: 'Addy.io' },
  { id: 'cloaked', label: 'Cloaked' },
] as const;
export type ProviderId = (typeof PROVIDERS)[number]['id'];

type Spec = {
  label: string;
  max: number;
  required?: boolean;
  email?: boolean;
  multiline?: boolean;
  /** Several values under one name, such as a group of checkboxes. */
  many?: number;
  /** The only values accepted. Anything else is invalid. */
  options?: readonly string[];
};

export const SPECS: Record<FormName, Record<string, Spec>> = {
  waitlist: {
    email: { label: 'Email', max: 254, required: true, email: true },
    providers: { label: 'Services', max: 40, many: PROVIDERS.length, options: PROVIDERS.map((p) => p.id) },
    other: { label: 'Another service', max: 80 },
  },
};

const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

// Control characters, and the bidirectional overrides that can disguise text, never survive.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/g;

function clean(raw: string, multiline: boolean): string {
  const v = raw.replace(/\r\n?/g, '\n').replace(CONTROL, '');
  if (multiline) return v.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return v.replace(/\s+/g, ' ').trim();
}

export type Checked =
  | { ok: true; fields: Record<string, string | string[]> }
  | { ok: false; invalid: string[] };

/**
 * Checks one form's fields. Unknown fields are dropped, empty optional fields are left out, and anything
 * too long, missing, malformed or not among a field's options is listed in `invalid`.
 */
export function checkFields(form: FormName, get: (name: string) => string[]): Checked {
  const fields: Record<string, string | string[]> = {};
  const invalid: string[] = [];
  for (const [name, spec] of Object.entries(SPECS[form])) {
    const values = get(name).map((v) => clean(v, !!spec.multiline)).filter(Boolean);
    const allowed = (v: string) => !spec.options || spec.options.includes(v);
    if (spec.many) {
      const unique = [...new Set(values)];
      if (unique.length > spec.many || unique.some((v) => v.length > spec.max || !allowed(v))) invalid.push(name);
      else if (unique.length) fields[name] = unique;
      continue;
    }
    const v = values[0] ?? '';
    if (!v) {
      if (spec.required) invalid.push(name);
      continue;
    }
    if (v.length > spec.max || (spec.email && !emailOk(v)) || !allowed(v)) {
      invalid.push(name);
      continue;
    }
    fields[name] = v;
  }
  return invalid.length ? { ok: false, invalid } : { ok: true, fields };
}

/** The key the waitlist is stored under: the address, lower-cased, so the same person isn't listed twice. */
export const emailKey = (email: string) => email.trim().toLowerCase();
