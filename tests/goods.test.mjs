import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toProducts, choices, fits, carried, scopeOf, packOf, brandsOf, drawPack, carriedAny, kindOf } from '../js/goods.js';
import { P, PIDS, addGoods, keepGoods } from '../js/data.js';
import { pickForShelves, fillRetail } from '../js/autofill.js';

const u = (...n) => [...n, 0, 0, 0, 0, 0, 0].slice(0, 6);
const rows = [
  ['1', 'Island Farms 2% Milk (4 L)', 'Chilled Dairy', 'Milk & Cream', u(90)],
  ['2', 'Island Farms Salted Butter (454 g)', 'Chilled Dairy', 'Butter', u(40)],
  ['3', 'Rise Lemon Kombucha (414 ml)', 'Chilled (Non-Dairy)', 'Beverage', u(0, 9)],
  ['4', 'Coca-Cola Classic (355 ml)', 'Beverage', 'Pop', u(30)],
  ['5', 'Dan-D-Pak Curry Powder (100 g)', 'Condiment', 'Herb & Spice', u(5)],
  ['6', 'Bottle Deposit', 'Bottle Return', '', u(500)],
];

test('a cooler offers only the chilled categories, by subcategory', () => {
  const all = toProducts(rows);
  assert.deepEqual(all.filter(p => fits(p, 'cooler')).map(p => p.plu), ['1', '2', '3']);
  assert.deepEqual(choices(all, 'cooler').map(c => [c.label, c.n]), [['All cooler items', 3], ['Milk & Cream', 1], ['Butter', 1], ['Chilled drinks', 1]]);
});
test('an aisle offers everything, main categories first, chilled last', () => {
  assert.deepEqual(choices(toProducts(rows)).map(c => c.key), ['all', 'Beverage', 'Condiment', 'Chilled Dairy', 'Chilled (Non-Dairy)']);
});
test('chilled, frozen and dry items each stay in their own part of the store', () => {
  const all = toProducts([...rows, ['8', 'Peas (500 g)', 'Frozen', 'Vegetable & Fruit', u(3)], ['9', 'Brand new', 'A new category', 'X', u()]]), at = s => all.filter(p => fits(p, s)).map(p => p.plu);
  assert.deepEqual([at('cooler'), at('frozen'), at('cold'), at('dry')], [['1', '2', '3'], ['8'], ['1', '2', '3', '8'], ['4', '5', '9']]);
  assert.deepEqual(choices(all, 'frozen').map(c => c.label), ['All freezer items', 'Vegetable & Fruit']);
});
test('which part of the store a fixture is', () => {
  const s = (kind, o) => scopeOf({ kind, ...o });
  assert.equal(s('aisle', { name: 'Snacks' }), 'dry');
  assert.equal(s('aisle', { name: 'Frozen foods' }), 'frozen');
  assert.equal(s('aisle', { name: 'Frozen foods', look: 'shelves' }), 'dry'); // picked by hand
  assert.equal(s('aisle', { look: 'freezer' }), 'frozen');
  assert.equal(s('end'), 'dry');
  assert.equal(s('coldcap'), 'drinks'); // chilled items, and pop, juice and water from the aisles
  assert.equal(s('multideck', { name: 'Deli counter' }), 'cooler');
  assert.equal(s('cooler', { zones: ['Chilled', 'Dairy'] }), 'cooler');
  assert.equal(s('cooler', { zones: ['Frozen', 'Frozen'] }), 'frozen');
  assert.equal(s('cooler', { zones: ['Chilled', 'Frozen'] }), 'cold');
  assert.equal(s('cooler', { name: 'Ice cream freezer', zones: ['Chilled'] }), 'frozen');
  assert.equal(s('aisle', { name: 'Frozen foods', goods: 'cooler' }), 'cooler'); // the pick wins over the name
  assert.equal(s('cooler', { zones: ['Chilled'], goods: 'frozen' }), 'frozen');
  assert.equal(s('aisle', { goods: 'toString' }), 'dry');
});
test('sizes follow the pack size and the kind of product', () => {
  const at = (n, c, s) => packOf(n, c, s);
  assert.equal(at('X Milk (4 L)', 'Chilled Dairy', 'Milk & Cream').kind, 'jug');
  assert.ok(at('X Milk (1 L)', 'Chilled Dairy', 'Milk & Cream').w < at('X Milk (2 L)', 'Chilled Dairy', 'Milk & Cream').w);
  assert.equal(at('X Greek Yogurt (100 g x 4 ct)', 'Chilled Dairy', 'Yogurt & Yogurt Drinks').kind, 'cups');
  assert.equal(at('X Vanilla Ice Cream (500 ml)', 'Frozen', 'Dessert').kind, 'tub');
  assert.equal(at('X Large Eggs (12 ct)', 'Chilled (Non-Dairy)', 'Eggs').w, 30);
  for (const n of ['No size', 'Odd (1.2.3 kg)', '(x)', 'Pack (6 ct)']) for (const c of ['Chilled Dairy', 'Beverage', 'Frozen', 'Bulk']) { const z = at(n, c, ''); assert.ok(z.w > 0 && z.h > 0, `${n} ${c}`); }
});
test('brands come from the words many names start with', () => {
  const b = brandsOf(['Island Farms 2% Milk (4 L)', 'Island Farms Butter (454 g)', 'Island Farms Cream (1 L)', 'Silk Oat Milk (1 L)', 'Silk Soy Milk (1 L)', 'Silk Almond Creamer (1 L)']);
  assert.equal(b('Island Farms Butter (454 g)'), 'Island Farms');
  assert.equal(b('Silk Soy Milk (1 L)'), 'Silk');
});
test('names are escaped in the drawn pack', () => {
  assert.ok(!/<script/.test(drawPack({ name: '<script> & Co (1 L)', brand: '<script>', kind: 'carton', w: 7, h: 20 })));
});
test('new items in the list show up, once, and a store keeps the names it uses', () => {
  addGoods(rows); addGoods([...rows, ['7', 'New Yogurt (650 g)', 'Chilled Dairy', 'Yogurt & Yogurt Drinks', u()]]);
  assert.equal(PIDS.filter(id => id === 'u1').length, 1);
  assert.ok(PIDS.includes('u7'));
  const st = { cooler: { doors: [{ w: 76, shelves: [{ h: 40, blocks: [{ id: 'u1', f: 1 }, { id: 'u99', f: 1 }] }] }] }, goods: { u99: ['Gone Milk (1 L)', 'Gone', 'Chilled Dairy', 'Milk & Cream'], u2: ['Not used', '', '', ''] } };
  keepGoods(st);
  assert.deepEqual(Object.keys(st.goods).sort(), ['u1', 'u99']);
  assert.equal(st.goods.u1[0], 'Island Farms 2% Milk (4 L)');
});
test('Auto-fill keeps the best sellers when not everything fits', () => {
  const ids = Array.from({ length: 40 }, (_, i) => { const id = 'k' + i; P[id] = { id, name: id, brand: 'B' + (i % 7), cat: 'x', sub: 's' + (i % 3), w: 10, h: 10, avg: i }; return id; });
  const secs = [{ w: 76, shelves: [1, 2, 3].map(() => ({ h: 40, blocks: [] })) }];
  const list = pickForShelves(ids, secs, fillRetail), r = fillRetail(secs, list);
  assert.ok(r.placed >= 3, String(r.placed));
  assert.ok(secs[0].shelves.flatMap(s => s.blocks).some(b => b.id === 'k39'));
});
test('a store carries what it sold, and nothing that is missing from the products list', () => {
  const [milk, , kombucha] = toProducts(rows);
  assert.deepEqual([carried(milk, 0), carried(milk, 1), carried(kombucha, 1), carried({ id: 'g1' }, 0)], [true, false, true, false]);
});
test('an average store: only the stores that sold it count, and the best 10% of a subcategory is top', () => {
  const all = toProducts([[10, 0], [0, 40], [90, 90], [0, 0]].map((m, i) => [String(i), 'Milk ' + i, 'Chilled Dairy', 'Milk & Cream', m.map(v => v / 10), m]));
  assert.deepEqual(all.map(p => p.avg), [10, 40, 90, 0]);
  assert.deepEqual(all.map(p => p.top), [false, false, true, false]);
  const many = toProducts(Array.from({ length: 21 }, (_, i) => [String(i), 'Tea ' + i, 'Tea', 'Tea', [1], [i + 1]]));
  assert.deepEqual(many.filter(p => p.top).map(p => p.avg), [19, 20, 21]); // 10% of 21, rounded up
});
test('a cooler endcap offers chilled items and drinks, but no tea', () => {
  const all = toProducts([...rows, ['4', 'Coke (355 ml)', 'Beverage', 'Carbonated Beverage', u(30)], ['8', 'Green Tea (20 g)', 'Beverage', 'Tea', u(3)]]);
  assert.deepEqual(choices(all, 'drinks').map(c => c.label), ['All cooler items and drinks', 'Pop & soda', 'Milk & Cream', 'Butter', 'Chilled drinks']);
});
test('all stores: sold in any of them', () => {
  assert.equal(carriedAny({ units: [1, 2, 3] }), true);
  assert.equal(carriedAny({ units: [1, 0, 3] }), true);
  assert.equal(carriedAny({ units: [0, 0] }), false);
});

test('the category on a shelf: the subcategory of a cold item, the main one of a dry item', () => {
  assert.equal(kindOf({ cat: 'Chilled Dairy', sub: 'Cheese' }), 'Cheese');
  assert.equal(kindOf({ cat: 'Chilled (Non-Dairy)', sub: 'Beverage' }), 'Chilled drinks');
  assert.equal(kindOf({ cat: 'Condiment', sub: 'Salsa' }), 'Condiment');
  assert.equal(kindOf({ cat: 'Condiment', sub: 'Salsa' }, true), 'Salsa');
  assert.equal(kindOf({ cat: 'Condiment' }, true), 'Condiment');
});
