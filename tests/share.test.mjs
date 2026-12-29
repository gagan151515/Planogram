import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shareOut, tilesFor, salesOf, tilesNamed, oneMore, oneLess, countOf } from '../js/share.js';
import { fillByPlan } from '../js/autofill.js';
import { P, PIDS } from '../js/data.js';

const row = (cat, sub, sales) => ['1', 'x', cat, sub, [1, 0], sales, 1];
const cats = [{ key: 'a', cat: 'D', sales: 50 }, { key: 'b', cat: 'N', sales: 30 }, { key: 'c', cat: 'D', sales: 20 }];

test('the shelves always add up to the number to share out', () => {
  assert.deepEqual(shareOut([1, 1, 1], 10).reduce((a, b) => a + b), 10);
  assert.deepEqual(shareOut([50, 30, 20], 10), [5, 3, 2]);
  assert.deepEqual(shareOut([0, 0], 5), [0, 0]);
  for (let n = 0; n < 60; n++) assert.equal(shareOut([93, 59, 32, 30, 5.5, .3], n).reduce((a, b) => a + b), n);
});
test('cooler, dry and frozen each count only their own items, for one store', () => {
  const rows = [row('Chilled Dairy', 'Butter', [10, 99]), row('Beverage', 'Water', [7, 1]), row('Beverage', 'Tea', [5, 1]), row('Frozen', 'Dessert', [3, 1]), row('Bottle Return', '', [8, 8])];
  assert.deepEqual(salesOf(rows, 0, 'cooler').map(c => [c.name, c.sales]), [['Butter', 10]]);
  assert.deepEqual(salesOf(rows, 0, 'dry').map(c => [c.name, c.sales]), [['Beverage', 12]]);
  assert.deepEqual(salesOf(rows, 1, 'frozen').map(c => [c.name, c.sales]), [['Dessert', 1]]);
});
test('categories of one main category stay together', () => assert.equal(tilesFor(cats, 10).join(''), 'aaaaaccbbb'));
test('an aisle gets the categories in its name first, and the numbers stay the same', () => {
  const dry = [['Baked Goods', 5], ['Snacks Sweet', 4], ['Beverage', 3]].map(([key, sales]) => ({ key, cat: key, sales }));
  const t = tilesNamed(dry, [['Pop (map 24)', 4], ['Map 23', 4], ['Bread wall', 4]]);
  assert.deepEqual(t.slice(0, 3), ['Beverage', 'Beverage', 'Beverage']);
  assert.deepEqual(t.slice(8), Array(4).fill('Baked Goods'));
  assert.deepEqual(t.slice().sort(), tilesFor(dry, 12).sort());
});
test('one shelf more takes an empty one first, then from the category most over its share', () => {
  assert.equal(oneMore(['a', '', 'b', 'c'], cats, 'b').join(), 'a,b,b,c');
  const t = oneMore(tilesFor(cats, 10), cats, 'b');
  assert.equal(countOf(t, 'b'), 4); assert.equal(t.length, 10);
  assert.equal(oneMore(['b', 'b'], cats, 'b'), null);
  assert.equal(oneLess(['a', 'b', 'a'], 'a').join(), 'a,b,');
});
test('filling keeps every shelf to its own category and within its width', () => {
  [['m1', 'Milk', 9, 25], ['m2', 'Milk', 12, 28], ['e1', 'Eggs', 30, 8]].forEach(([id, sub, w, h], i) => { P[id] = { id, name: id, brand: id, cat: 'Chilled Dairy', sub, w, h, units: [9 - i] }; PIDS.push(id); });
  const s = { w: 100, shelves: Array.from({ length: 5 }, () => ({ h: 34, blocks: [] })) }, keys = ['Milk', 'Milk', 'Eggs', 'Eggs', ''];
  s.shelves[1].blocks = [{ id: 'kept', f: 1 }];
  const r = fillByPlan(s.shelves.map((sh, i) => ({ s, sh, key: keys[i] && 'Chilled Dairy|' + keys[i] })), 'cooler', 0, new Set(['m2']));
  assert.deepEqual(s.shelves[1].blocks, [{ id: 'kept', f: 1 }]);
  assert.deepEqual(s.shelves.map(sh => [...new Set(sh.blocks.map(b => b.id))].join()), ['m1', 'kept', 'e1', 'e1', '']);
  s.shelves.forEach((sh, i) => { if (i !== 1) assert.ok(sh.blocks.reduce((t, b) => t + P[b.id].w * b.f, 0) <= 100); });
  assert.equal(r.bare, 0);
});
