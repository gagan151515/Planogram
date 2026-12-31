// Sent endcaps that lost their History entry are brought back from the email's item list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lostSends, fromMail } from '../js/sends.js';

const T = Date.parse('2026-01-05T20:00:00Z'), mail = (at, x = {}) => ({ id: `outbox:${at}`, data: { ...x } });
const entry = (id, at, x = {}) => ({ id: `archive:endcap:${id}`, meta: { status: 'sent', sentAt: new Date(at).toISOString(), ...x } });

test('only real sends without an entry count as lost', () => {
  const mails = [mail(T), mail(T + 18 * 60e3), mail(T + 60 * 60e3, { test: true })];
  assert.deepEqual(lostSends(mails, [entry(1, T + 60e3)]).map(m => m.id), [`outbox:${T + 18 * 60e3}`]);
  assert.equal(lostSends(mails, [entry(T, T), entry(T + 18 * 60e3, T + 18 * 60e3, { hidden: true })]).length, 0, 'a deleted one does not come back');
  assert.equal(lostSends([mail(T)], [entry(1, T, { status: 'draft' })]).length, 1);
  assert.equal(lostSends([mail(T, { kind: 'planogram' })], []).length, 0, 'a store planogram is not an endcap');
});

test('an endcap is rebuilt as the email listed it, with the sign in its place', () => {
  const item = (key, plu, f) => ({ key, plu, name: key, f, s: 7, w: 5, h: 5 });
  const base = { title: 'Promo', sign: 'A', sign2: 'B', w: 121.92, eye: [], shelves: [['a', 'sign1', 'b'], []], shelves2: [[], []], items: [{ key: 'sign1', kind: 'sign', text: 'A' }, item('a', '111', 1), item('b', '222', 1)] };
  const row = (endcap, shelf, plu, name, f, s) => ({ endcap, shelf, plu, name, brand: '', size: '1 kg', f, s });
  const got = fromMail({ title: 'Promo', items: [row(1, 1, '111', 'a', 1, 3), row(1, 1, '222', 'b', 2, 1), row(2, 2, '333', 'Oat Rings', 1, 1)] }, base);
  assert.deepEqual(got.shelves, [['a', 'sign1', 'b'], []]);
  assert.equal(got.shelves2[1].length, 1);
  assert.equal(got.items.find(i => i.key === 'a').s, 3);
  assert.equal(got.items.find(i => i.key === got.shelves2[1][0]).name, 'Oat Rings');
  assert.equal(base.items[1].s, 7, 'the other copy is not changed');
});
