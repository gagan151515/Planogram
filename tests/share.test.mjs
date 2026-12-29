import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shareOut, tilesFor, salesOf, oneMore, oneLess, countOf, openAfter } from '../js/share.js';
import { fillByPlan, facingsBySales, fillBare, stackOf, fillSecs, fillRetail } from '../js/autofill.js';
import { P, PIDS } from '../js/data.js';

const row = (cat, sub, sales) => ['1', 'x', cat, sub, [1, 0], sales, 1];
const cats = [{ key: 'a', cat: 'D', sales: 50 }, { key: 'b', cat: 'N', sales: 30 }, { key: 'c', cat: 'D', sales: 20 }];

test('the shelves always add up to the number to share out', () => {
  assert.deepEqual(shareOut([1, 1, 1], 10).reduce((a, b) => a + b), 10);
  assert.deepEqual(shareOut([50, 30, 20], 10), [5, 3, 2]);
  assert.deepEqual(shareOut([0, 0], 5), [0, 0]);
  for (let n = 0; n < 60; n++) assert.equal(shareOut([93, 59, 32, 30, 5.5, .3], n).reduce((a, b) => a + b), n);
});
test('a category that needs only a few shelves leaves the others to the rest', () => {
  assert.deepEqual(shareOut([50, 30, 20], 10, [2]), [2, 5, 3]);
  assert.deepEqual(shareOut([50, 30, 20], 10, [9]), [5, 3, 2]);
  assert.deepEqual(shareOut([50], 10, [2]), [10]);
  assert.equal(salesOf(Array.from({ length: 9 }, () => row('Chilled (Non-Dairy)', 'Eggs', [5, 0])), 0, 'cooler')[0].max, 3);
});
test('cooler, dry and frozen each count only their own items, for one store', () => {
  const rows = [row('Chilled Dairy', 'Butter', [10, 99]), row('Beverage', 'Water', [7, 1]), row('Beverage', 'Tea', [5, 1]), row('Frozen', 'Dessert', [3, 1]), row('Bottle Return', '', [8, 8])];
  assert.deepEqual(salesOf(rows, 0, 'cooler').map(c => [c.name, c.sales]), [['Butter', 10]]);
  assert.deepEqual(salesOf(rows, 0, 'dry').map(c => [c.name, c.sales]), [['Beverage', 12]]);
  assert.deepEqual(salesOf(rows, 1, 'frozen').map(c => [c.name, c.sales]), [['Dessert', 1]]);
});
test('categories of one main category stay together', () => assert.equal(tilesFor(cats, 10).join(''), 'aaaaaccbbb'));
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
  assert.deepEqual(s.shelves.map(sh => [...new Set(sh.blocks.map(b => b.id))].join()), ['m1', 'kept', '', 'e1', '']); // one product for two shelves: it does not go in a second spot
  s.shelves.forEach((sh, i) => { if (i !== 1) assert.ok(sh.blocks.reduce((t, b) => t + P[b.id].w * b.f, 0) <= 100); });
  assert.equal(r.bare, 1);
});
test('facings follow the sales: twice the units is about twice the facings, slow items stay at 1', () => {
  [['x', 20], ['y', 10], ['z', 1]].forEach(([id]) => { P[id] = { id, name: id, w: 10, h: 20 }; });
  const sold = { x: 200, y: 100, z: 5 };
  assert.deepEqual(facingsBySales(['x', 'y', 'z'], 130, id => sold[id]), { x: 8, y: 4, z: 1 });
  assert.deepEqual(facingsBySales(['x', 'y'], 60, id => sold[id], () => 2), { x: 4, y: 2 }); // over one shelf each, only because there is room
});
test('no product stands in two places: an empty shelf gets products without a place, else half of a fuller shelf', () => {
  const item = (id, cat, u) => { P[id] = { id, name: id, cat, w: 10, h: 20, units: [u] }; };
  item('m1', 'Milk', 50); item('m2', 'Milk', 10); item('m3', 'Milk', 5); item('j1', 'Juice', 900);
  const sh = (...ids) => ({ h: 34, blocks: ids.map(id => ({ id, f: 1 })) }), ids = x => x.blocks.map(b => b.id).join();
  const own = sh('m2'), a = sh(), b = sh(), s = { w: 100, shelves: [own, a, b] };
  assert.equal(fillBare([s], ['m1', 'm2', 'j1'], 0, new Set([a, b])).placed, 2);
  assert.deepEqual([own, a, b].map(ids), ['m2', 'm1', 'j1']); // milk with milk first
  assert.equal(own.blocks[0].f, 1); assert.equal(a.blocks[0].f, 9); // what was there before stays as it was
  const full = sh('m1', 'm2', 'm3'), bare = sh();
  fillBare([{ w: 100, shelves: [full, bare] }], [], 0, new Set([full, bare]));
  assert.deepEqual([full, bare].map(ids), ['m1,m2', 'm3']);
});
test('flat things are stacked, up to 4 high and with room for a hand, and then need fewer facings', () => {
  const butter = { id: 'bu', name: 'Butter (454 g)', w: 12, h: 6.5, kind: 'block', cat: 'Milk', units: [100] }, milk = { id: 'mi', name: 'Milk (1 L)', w: 12, h: 23, kind: 'carton', cat: 'Milk', units: [100] };
  P.bu = butter; P.mi = milk;
  assert.deepEqual([stackOf(butter, { h: 34 }), stackOf(butter, { h: 18 }), stackOf(butter, { h: 8 }), stackOf({ ...butter, sub: 'Eggs' }, { h: 34 }), stackOf(milk, { h: 60 }), stackOf(butter, { h: 999 })], [4, 2, 1, 3, 1, 1]);
  const yog = { name: 'Plain Greek Yogurt (650 g)', w: 9.2, h: 11.1, kind: 'tub' };
  assert.deepEqual([stackOf(yog, { h: 45 }), stackOf(yog, { h: 24 }), stackOf({ ...yog, name: 'Yogurt Drink' }, { h: 45 }), stackOf({ ...yog, name: 'Sauce' }, { h: 45 })], [2, 1, 1, 1]);
  const sh = { h: 34, blocks: [{ id: 'bu', f: 1 }, { id: 'mi', f: 1 }] };
  fillBare([{ w: 120, shelves: [sh] }], [], 0, new Set([sh]));
  assert.equal(sh.blocks[0].s, 4); assert.equal(sh.blocks[1].s, undefined);
  assert.ok(sh.blocks[0].f < sh.blocks[1].f);
});
test('eggs always get one facing, stacked, and the rest of their shelf gets other products', () => {
  const mk = (id, sub, w, sold) => { P[id] = { id, name: id, w, h: 7, kind: 'block', cat: 'Milk', sub, brand: id, units: [sold] }; return id; };
  const eggs = [mk('e1', 'Eggs', 30, 900), mk('e2', 'Eggs', 30, 500)], other = mk('ot', 'Cheese', 10, 5);
  assert.deepEqual(facingsBySales([...eggs, other], 120, id => P[id].units[0]), { e1: 1, e2: 1, ot: 6 });
  assert.deepEqual(facingsBySales(eggs, 300, id => P[id].units[0]), { e1: 1, e2: 1 });
  const sh = { h: 34, blocks: eggs.map(id => ({ id, f: 1 })) };
  fillBare([{ w: 120, shelves: [sh] }], [other], 0, new Set([sh]));
  assert.deepEqual(sh.blocks.map(b => [b.id, b.f, b.s]), [['e1', 1, 3], ['e2', 1, 3], ['ot', 5, 4]]);
  for (const fill of [fillSecs, fillRetail]) { const x = { h: 34, blocks: [] }; fill([{ w: 120, shelves: [x] }], [...eggs, other]); assert.ok(x.blocks.length === 3 && x.blocks.every(b => b.f === 1 || b.id === 'ot'), fill.name); }
});

test('after a fill the shelves it was for open: where it was started from, or the only ones filled', () => {
  const u = (id, name) => ({ id, secs: [{ name }] }), aisle = u('aisle/1', 'B1'), wall = u('multideck/2', '1');
  assert.equal(openAfter([aisle, wall], 'multideck/2'), 'multideck/2');
  assert.equal(openAfter([aisle, wall], 'aisle/1/A/2'), 'aisle/1/A/2');
  assert.equal(openAfter([aisle, wall], 'aisle/10'), ''); // not aisle 1
  assert.equal(openAfter([aisle, wall]), '');
  assert.equal(openAfter([aisle]), 'aisle/1/B');
  assert.equal(openAfter([wall], 'aisle/3'), 'multideck/2');
});
