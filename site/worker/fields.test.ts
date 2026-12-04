// `node --test worker/fields.test.ts` (part of `npm run check:worker`). Node runs the TypeScript directly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFields, isFormName } from './fields.ts';
import { compose } from './email.ts';

const from = (fields: Record<string, string | string[]>) => (name: string) => {
  const v = fields[name];
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
};

test('only the listed forms are known', () => {
  assert.ok(isFormName('contact'));
  assert.ok(!isFormName('newsletter'));
  assert.ok(!isFormName(undefined));
});

test('known fields are kept and cleaned, unknown ones dropped', () => {
  const out = checkFields('contact', from({
    name: '  Jane \n Murphy ',
    email: 'jane@example.ie',
    message: 'Line one\r\n\r\n\r\n\r\nLine two‮',
    referral: '',
    favourite_colour: 'green',
  }));
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.equal(out.fields.name, 'Jane Murphy');
  assert.equal(out.fields.message, 'Line one\n\nLine two');
  assert.equal(out.fields.referral, undefined);
  assert.equal(out.fields.favourite_colour, undefined);
});

test('missing, malformed and over-long fields are reported', () => {
  const out = checkFields('contact', from({ name: '', email: 'not-an-address', message: 'x'.repeat(3001) }));
  assert.equal(out.ok, false);
  if (out.ok) return;
  assert.deepEqual(out.invalid.sort(), ['email', 'message', 'name']);
});

test('the email names the form and the sender, and marks tests', () => {
  const fields = { name: 'Jane Murphy', email: 'jane@example.ie', message: 'Hello', phone: '+353 1 234 5678' };
  const live = compose('contact', fields, { receivedAt: new Date('2026-11-28T15:00:00Z'), test: false });
  assert.equal(live.subject, 'Website enquiry: Jane Murphy');
  assert.match(live.text, /Phone: \+353 1 234 5678/);
  assert.match(live.text, /Message:\nHello/);
  assert.match(live.text, /write straight back to Jane\./);
  const test_ = compose('contact', fields, { receivedAt: new Date(), test: true });
  assert.match(test_.subject, /^\[Test\] /);
  assert.match(test_.text, /preview or test copy/);
});
