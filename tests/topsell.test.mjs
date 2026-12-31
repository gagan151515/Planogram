import test from 'node:test';
import assert from 'node:assert/strict';
import { topOf, dealOf } from '../js/advise.js';

const months = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`), same = v => Array(12).fill(v), none = same(0);
const row = (plu, cat, a, b, pa, pb) => [plu, 'Item ' + plu, cat, '', [a, b], [pa, pb], [0, 0]];
const d = { months, rows: [row('1', 'Snacks Sweet', same(10), same(1), 120, 12), row('2', 'Chilled Dairy', same(2), same(5), 900, 100), row('3', 'Bottle Return', same(99), none, 0, 0)] };
const plus = l => l.map(r => r.plu).join();

test('ranked by units or by sales $, all stores added up', () => {
  assert.equal(plus(topOf(d, 'units', '')), '1,2'); // no price: not in the list
  assert.equal(plus(topOf(d, 'money', '')), '2,1');
  assert.equal(plus(topOf(d, 'units', 'keeps')), '1');
  assert.deepEqual([topOf(d, 'units', '')[0]].map(r => [r.no, r.units, r.money, r.st]), [[1, 132, 132, [0, 1]]]);
});
test('good for a volume deal only when it sells evenly, all year, in most stores', () => {
  const ok = (u, stores = 6) => dealOf(u, months, stores)[0], at = (i, v) => same(100).with(i, v);
  assert.ok(ok(same(100)));
  assert.ok(!ok(same(100), 3));
  assert.ok(!ok(at(11, 0))); // stopped
  assert.ok(!ok(at(0, 0))); // new
  assert.ok(!ok(at(5, 250))); // one big month
  assert.ok(!ok(at(5, 40))); // one empty month
  assert.ok(!ok([...same(100).slice(2), 60, 60])); // going down
  assert.match(dealOf(at(5, 250), months, 6)[1], /250 in June/);
});
