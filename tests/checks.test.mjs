import test from 'node:test';
import assert from 'node:assert/strict';
import { problems, rightPlace, WRONG, TWICE, SHORT, NOSIZE } from '../js/checks.js';
import { advisor, NO } from '../js/suggest.js';
import { plain, wordsOf } from '../js/util.js';

const row = (plu, name, cat, sub, units = [5, 5]) => [plu, name, cat, sub, units, units.map(u => u * 3), 9];

test('an item in the wrong category is found, a right one is left alone', () => {
  assert.match(rightPlace('Island Farms 6% Milk (4 L)', 'Snacks Sweet', 'Gums & Candies'), /Milk & Cream/);
  assert.equal(rightPlace('Island Farms 2% Milk (4 L)', 'Chilled Dairy', 'Milk & Cream'), null);
  assert.equal(rightPlace('Hardbite Onion & Yogurt Kettle Chips (150 g)', 'Snacks Plain & Salty', 'Chips'), null);
  assert.equal(rightPlace('Something New (1 L)', 'Pet', 'Pet Food'), null);
});
test('each kind of problem', () => {
  const rows = [row('1', 'Slab Bar (50 g)', 'Snacks Sweet', 'Bar', [9, 0]), row('2', 'Slab Bar (50 g)', 'Snacks Sweet', 'Bar', [0, 7]), row('3', 'HIGHLAND SHORTBR', 'Snacks Sweet', 'Bar'), row('4', 'HIGHLAND SHORTBR', 'Snacks Sweet', 'Bar'),
    row('5', 'Plain Loaf', 'Baked Goods', 'X'), row('6', 'Loose Nuts', 'Bulk', 'X'), row('7', 'New (1 kg)', 'Uncategorized', 'X'), row('8', 'AVALON BOTTLE', 'Bottle Return', 'X')];
  assert.deepEqual(problems(rows).map(x => [x.kind, x.row[0]]), [[WRONG, '7'], [TWICE, '1'], [TWICE, '2'], [SHORT, '3'], [SHORT, '4'], [NOSIZE, '5']]);
});
test('an item the store sells under another PLU is not suggested', () => {
  const shelf = [40, 60, 80, 100].map((u, i) => row('m' + i, `Milk ${i} (1 L)`, 'Dairy', 'Milk', [u, u, u])), a = row('a', 'Best (1 L)', 'Dairy', 'Milk', [200, 200, 0]), b = row('b', 'BEST (1 L)', 'Dairy', 'Milk', [0, 0, 90]);
  assert.deepEqual([advisor([...shelf, a], 8)(a, 2).say, advisor([...shelf, a, b], 8)(a, 2).say, advisor([...shelf, a, b], 8)(a, 2).why], ['List it', NO, 'Already sold under PLU b']);
});
test('search ignores apostrophes, hyphens, accents and capitals', () => {
  const finds = (q, name) => wordsOf(q).every(w => plain(name).includes(w));
  for (const [q, n] of [['lays', "Lay's Classic (66 g)"], ["Lay’s", "Lay's Classic (66 g)"], ['cocacola', 'Coca-Cola Mexico'], ['coca cola', 'Coca-Cola Mexico'], ['creme', 'Crème Fraîche'], ['m&m', "M&M's"], [' ', 'x']]) assert.ok(finds(q, n), q);
  assert.ok(!finds('lays', 'Play Snacks'));
});
