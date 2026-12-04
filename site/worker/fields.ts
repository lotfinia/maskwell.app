// What each form may send, and how the Worker cleans it (DEPLOYMENT.md, Phase 4).
// Pure functions only, so `node --test` can run worker/fields.test.ts without the Workers runtime.
//
// To add a form: add its name to FORMS, its fields to SPECS and its title to FORM_TITLES, then build it like
// src/components/ContactForm.astro (a hidden `form` input with the name, and <FormGuard action="..." />).

export const FORMS = ['contact'] as const;
export type FormName = (typeof FORMS)[number];
export const isFormName = (v: unknown): v is FormName => typeof v === 'string' && (FORMS as readonly string[]).includes(v);

type Spec = {
  label: string;
  max: number;
  required?: boolean;
  email?: boolean;
  multiline?: boolean;
  /** Several values under one name, such as a group of checkboxes. */
  many?: number;
};

// Field order here is the order they appear in the email.
export const SPECS: Record<FormName, Record<string, Spec>> = {
  contact: {
    name: { label: 'Name', max: 120, required: true },
    email: { label: 'Email', max: 254, required: true, email: true },
    phone: { label: 'Phone', max: 40 },
    message: { label: 'Message', max: 3000, required: true, multiline: true },
    referral: { label: 'How they found us', max: 120 },
  },
};

export const FORM_TITLES: Record<FormName, string> = {
  contact: 'Website enquiry',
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
 * too long, missing or malformed that the visitor must fix is listed in `invalid`.
 */
export function checkFields(form: FormName, get: (name: string) => string[]): Checked {
  const fields: Record<string, string | string[]> = {};
  const invalid: string[] = [];
  for (const [name, spec] of Object.entries(SPECS[form])) {
    const values = get(name).map((v) => clean(v, !!spec.multiline)).filter(Boolean);
    if (spec.many) {
      if (values.length > spec.many || values.some((v) => v.length > spec.max)) invalid.push(name);
      else if (values.length) fields[name] = [...new Set(values)];
      continue;
    }
    const v = values[0] ?? '';
    if (!v) {
      if (spec.required) invalid.push(name);
      continue;
    }
    if (v.length > spec.max || (spec.email && !emailOk(v))) {
      invalid.push(name);
      continue;
    }
    fields[name] = v;
  }
  return invalid.length ? { ok: false, invalid } : { ok: true, fields };
}
