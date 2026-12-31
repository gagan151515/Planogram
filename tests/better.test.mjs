import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pacesOf, reportOf, heavy } from '../js/better.js';
import { gapIn } from '../js/flow.js';

test('an average store: only the stores that sold it count', () => {
  const m = pacesOf([['1', 'A', 'Dairy', 'Milk', [10, 30, 0], [100, 300, 0], 5], ['2', 'B', 'Dairy', 'Milk', [0, 0, 8], [0, 0, 800], 5], ['3', 'C', 'Dairy', 'Milk', [0, 0, 0], [0, 0, 0], 0]], 10);
  assert.deepEqual([m.get('1').avg, m.get('1').units, m.get('1').stores, m.get('1').no, m.get('1').of], [20, 2, 2, 2, 2]);
  assert.equal(m.get('2').no, 1);
  assert.equal(m.has('3'), false);
});
test('sales lost and gained: an exchange of an exchange is one row, and what went back does not count', () => {
  const worth = id => ({ a: 5, b: 9, c: 20, d: 7, e: 3 })[id];
  const r = reportOf(new Set(['a', 'd', 'x']), new Set(['c', 'e', 'x']), [['a', 'b'], ['b', 'c']], worth);
  assert.deepEqual(r.rows, [{ out: 'a', in: 'c', lost: 5, gain: 20 }, { out: null, in: 'e', lost: 0, gain: 3 }, { out: 'd', in: null, lost: 7, gain: 0 }]);
  assert.deepEqual([r.lost, r.gain], [12, 23]);
  assert.equal(reportOf(new Set(['a']), new Set(['a']), [['a', 'b'], ['b', 'a']], worth).rows.length, 0);
});
test('empty space after the last product of a section', () => {
  const sec = b => ({ w: 100, shelves: [{ h: 30, blocks: b }] }), w = () => 10;
  assert.equal(gapIn([sec([{ id: 1, f: 4 }]), sec([{ id: 2, f: 1 }])], [0, 1], 0, 0, w), 60);
  assert.equal(gapIn([sec([{ id: 1, f: 10 }])], [0], 0, 0, w), 0);
  assert.equal(gapIn([sec([{ id: 1, f: 12 }]), sec([])], [0, 1], 1, 0, w), 80); // what runs on from the section before it takes room
});
test('heavy packs', () => {
  assert.deepEqual(['Milk (4 L)', 'Milk (1 L)', 'Yogurt (1.75 kg)', 'Yogurt (650 g)', 'Water (500 ml x 12 ct)', 'Eggs (12 ct)', 'Plain'].map(heavy), [true, false, true, false, true, false, false]);
});
