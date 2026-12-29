import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemSales, facingsFor } from '../js/itemsales.js';
import { P } from '../js/data.js';

const rows = [
  ['1', 'Plain', 'Dairy', 'Yogurt', [80, 0], [400, 0], 9],
  ['2', 'Honey', 'Dairy', 'Yogurt', [160, 8], [600, 40], 9],
  ['3', 'Milk', 'Dairy', 'Milk', [999, 9], [999, 9], 9],
];
test('the sales of one item, for one store, against its own subcategory', () => {
  assert.deepEqual(itemSales(rows, 8, '1', 0), { units: 10, money: 50, group: 'Yogurt', of: 2, rank: 2, share: .4 });
  assert.equal(itemSales(rows, 8, '1', 1).rank, 0); // not sold in the other store
  assert.equal(itemSales(rows, 8, 'x', 0), null);
});
test('facings by sales on its shelf: a stacked item needs fewer', () => {
  P.y1 = { id: 'y1', name: 'a', w: 10, h: 10, units: [100] }; P.y2 = { id: 'y2', name: 'b', w: 10, h: 10, units: [100] };
  assert.deepEqual(facingsFor([{ id: 'y1', f: 1 }, { id: 'y2', f: 1 }], 60, 0), { y1: 3, y2: 3 });
  assert.deepEqual(facingsFor([{ id: 'y1', f: 1 }, { id: 'y2', f: 1, s: 2 }], 60, 0), { y1: 4, y2: 2 });
});
