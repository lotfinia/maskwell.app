// `node --test worker/fields.test.ts` (part of `npm run check:worker`). Node runs the TypeScript directly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFields, emailKey, isFormName, PROVIDERS } from './fields.ts';

const from = (fields: Record<string, string | string[]>) => (name: string) => {
  const v = fields[name];
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
};

test('only the waitlist form is known', () => {
  assert.ok(isFormName('waitlist'));
  assert.ok(!isFormName('contact'));
  assert.ok(!isFormName(undefined));
});

test('Fastmail is the first service listed', () => {
  assert.equal(PROVIDERS[0].id, 'fastmail');
});

test('a signup keeps its address and services, cleaned, and drops unknown fields', () => {
  const out = checkFields('waitlist', from({
    email: '  Jane@Example.com ',
    providers: ['fastmail', 'icloud', 'fastmail'],
    other: '  My own‮ domain ',
    name: 'Jane Murphy',
  }));
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.equal(out.fields.email, 'Jane@Example.com');
  assert.deepEqual(out.fields.providers, ['fastmail', 'icloud']);
  assert.equal(out.fields.other, 'My own domain');
  assert.equal(out.fields.name, undefined);
});

test('services are optional', () => {
  const out = checkFields('waitlist', from({ email: 'jane@example.com' }));
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.equal(out.fields.providers, undefined);
});

test('a missing or malformed address, an unknown service, or an over-long answer is reported', () => {
  const out = checkFields('waitlist', from({ email: 'not-an-address', providers: ['fastmail', 'aol'], other: 'x'.repeat(81) }));
  assert.equal(out.ok, false);
  if (out.ok) return;
  assert.deepEqual(out.invalid.sort(), ['email', 'other', 'providers']);
  const empty = checkFields('waitlist', from({ email: '' }));
  assert.equal(empty.ok, false);
});

test('the same address in different case is one signup', () => {
  assert.equal(emailKey(' Jane@Example.COM '), emailKey('jane@example.com'));
});
