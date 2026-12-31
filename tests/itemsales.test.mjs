import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemSales } from '../js/itemsales.js';

const rows = [
  ['1', 'Plain', 'Dairy', 'Yogurt', [80, 0], [400, 0], 9],
  ['2', 'Honey', 'Dairy', 'Yogurt', [160, 8], [600, 40], 9],
  ['3', 'Milk', 'Dairy', 'Milk', [999, 9], [999, 9], 9],
];
test('the sales of one item, for one store, against its own subcategory', () => {
  assert.deepEqual(itemSales(rows, 8, '1', 0), { units: 10, money: 50, group: 'Yogurt', of: 2, rank: 2, share: .4 });
  assert.equal(itemSales(rows, 8, 'x', 0), null);
});
test('an item this store does not sell shows an average store, over the stores that sell it', () => {
  const all = [['1', 'Plain', 'Dairy', 'Yogurt', [80, 0, 40], [400, 0, 200], 9], ['2', 'Honey', 'Dairy', 'Yogurt', [0, 8, 0], [0, 100, 0], 9], ['3', 'Old', 'Dairy', 'Yogurt', [0, 0, 0], [0, 0, 0], 0]];
  assert.deepEqual(itemSales(all, 10, '1', 1), { units: 6, money: 30, group: 'Yogurt', of: 2, rank: 1, share: .75, stores: 2 });
  assert.equal(itemSales(all, 10, '3', 1).rank, 0); // no store sells it
});
