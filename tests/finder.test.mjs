import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spotsOf, findPlaced, findItems } from '../js/finder.js';
import { newItem } from '../js/plan.js';

const put = (plan, kind, o) => { const it = Object.assign(newItem(plan, kind), o); plan.items.push(it); return it; };
const sec = (w, ...shelves) => ({ w, shelves: shelves.map(ids => ({ h: 34, blocks: ids.map(id => ({ id, f: 1 })) })) });
const P = { milk: { name: 'Island Farms 2% Milk (4 L)', brand: 'Island Farms', plu: '5772600119' }, pop: { name: 'Coca-Cola (2 L)', brand: 'Coca-Cola', plu: '111' }, pea: { name: 'Peas', brand: 'McCain' }, bun: { name: 'Buns', brand: 'Bakery' }, over: { name: 'Past the end', brand: '' } };
const store = () => {
  const plan = { w: 4000, d: 2000, items: [], notes: [] };
  put(plan, 'aisle', { name: 'Pop', x: 100, y: 100, n: 2, secW: 100, sides: 2, capA: true });
  const ice = put(plan, 'aisle', { name: 'Frozen island', x: 800, y: 100, n: 1, secW: 100, sides: 2, look: 'freezer', shelves: 2 });
  put(plan, 'cooler', { name: '', x: 1500, y: 100, n: 1 }); put(plan, 'cooler', { name: 'Glass cooler', x: 2000, y: 100, n: 2 });
  const isle = put(plan, 'box', { name: 'Bakery', x: 2500, y: 300, len: 274, dep: 152 });
  return { id: 's3', name: 'T', plan, ice,
    aisles: [{ num: 1, name: 'Pop', sides: { A: [sec(100, [], []), sec(100, [], ['pop', 'pop', 'over'])], B: [sec(100, []), sec(100, [])] }, ends: { A: { sides: { A: [sec(120, ['pop'])] } }, B: null } },
      { num: 2, name: '', sides: { A: [sec(100, ['bun'], ['pea'])], B: [sec(100, [], [])] } }],
    cooler: { doors: [sec(76, []), sec(76, []), sec(76, [], ['milk'])] }, multideck: { sides: { A: [] } },
    islands: { [isle.id]: { sides: { A: [], B: [sec(100, ['bun'])], C: [], D: [] } } } };
};
const width = id => (id === 'over' ? 500 : 10);

test('says where a placed product is and which shape on the map holds it', () => {
  const st = store(), at = id => spotsOf(st, width).filter(s => s.id === id);
  assert.deepEqual(at('milk'), [{ id: 'milk', where: 'Glass cooler, Door 2, Shelf 2', sel: '[data-go="cooler"][data-no="2"] .fx' }]);
  assert.deepEqual(at('pea').map(s => [s.where, s.sel]), [['Aisle 2 · Side A, Shelf 2', '[data-aisle="2"] .hit[data-side="A"]:not([data-part])']]);
  assert.deepEqual(at('bun').map(s => s.sel).slice(0, 1), ['[data-aisle="2"] .hit[data-side="A"][data-part]']);
  assert.match(at('bun')[1].where, /^Bakery · /);
  assert.deepEqual(at('pop').map(s => s.where), ['Aisle 1 Pop · Side A, Section 2, Shelf 2', 'Aisle 1 · ' + at('pop')[1].where.split(' · ')[1]]); // twice on one shelf is one place
  assert.equal(at('over').length, 0); // runs past the end: not drawn, so not found
  st.aisles[0].ends.A.promo = true;
  assert.equal(at('pop').length, 1);
});

test('the home page search: exact PLU first, then names, then best sellers', () => {
  const row = (plu, name, sub, sales) => [plu, name, 'Dairy', sub, [1, 0], [sales, 0], 1];
  const rows = [row('50', 'Butter', 'Milk & Cream', 900), row('7750', 'Milk (4 L)', 'Milk & Cream', 10), row('81', 'Oat Milk', 'Milk & Cream', 70)];
  const plus = q => findItems(rows, q).map(r => r[0]);
  assert.deepEqual(plus('milk'), ['81', '7750', '50']);
  assert.deepEqual(plus('50'), ['50', '7750']);
  assert.deepEqual(plus('4 milk'), ['7750']);
  assert.deepEqual(plus(' '), []);
  assert.deepEqual(plus('ketchup'), []);
});

test('finds by name, brand or PLU, in any order of words', () => {
  const spots = spotsOf(store(), width), names = q => findPlaced(spots, P, q).map(h => h.p.name);
  assert.deepEqual(names('milk island'), ['Island Farms 2% Milk (4 L)']);
  assert.deepEqual(names('57726001'), ['Island Farms 2% Milk (4 L)']);
  assert.deepEqual(names('cocacola'), ['Coca-Cola (2 L)']);
  assert.deepEqual(names('mccain'), ['Peas']);
  assert.deepEqual(names('  '), []);
  assert.deepEqual(names('ketchup'), []);
});
