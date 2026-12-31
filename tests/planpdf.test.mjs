// The store PDF: every item once, in filling order.
import test from 'node:test';
import assert from 'node:assert/strict';
import { itemsOn, partsOf } from '../js/planpdf.js';

const sec = (w, ...rows) => ({ w, shelves: rows.map(l => ({ h: 30, blocks: l.map(([id, f, s]) => ({ id, f, ...(s ? { s } : {}) })) })) });
const width = () => 10;

test('items are numbered section by section, top shelf first, left to right', () => {
  const rows = itemsOn([sec(50, [['a', 1], ['b', 2]], [['c', 1, 3]]), sec(50, [['d', 1]], [])], true, width);
  assert.deepEqual(rows.map(r => [r.n, r.id, r.sec, r.shelf, r.pos, r.f, r.s]), [[1, 'a', 0, 0, 1, 1, 1], [2, 'b', 0, 0, 2, 2, 1], [3, 'c', 0, 1, 1, 1, 3], [4, 'd', 1, 0, 1, 1, 1]]);
});
test('an item pushed over into the next section is listed there', () => {
  const rows = itemsOn([sec(50, [['a', 5], ['b', 1]]), sec(50, [['c', 1]])], true, width);
  assert.deepEqual(rows.map(r => [r.id, r.sec, r.pos, r.x]), [['a', 0, 1, 0], ['b', 1, 1, 50], ['c', 1, 2, 60]]);
});
test('doors keep to themselves, and a too-full shelf is squeezed into its own door', () => {
  const rows = itemsOn([sec(50, [['a', 6], ['b', 4]]), sec(50, [['c', 1]])], false, width);
  assert.deepEqual(rows.map(r => [r.id, r.sec]), [['a', 0], ['b', 0], ['c', 1]]);
  assert.ok(rows[1].x + rows[1].w <= 50.01);
  assert.equal(rows[2].x, 50);
});
test('brand and size leave the name, and nothing is lost', () => {
  assert.deepEqual(partsOf({ name: 'Island Farms 2% Milk (2 L)', brand: 'Island Farms' }), { brand: 'Island Farms', size: '2 L', name: '2% Milk' });
  assert.deepEqual(partsOf({ name: 'Eggs', brand: 'Eggs' }), { brand: 'Eggs', size: '', name: 'Eggs' });
});
