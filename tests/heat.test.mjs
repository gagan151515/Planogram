import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heatOf, cutsOf, stepOf } from '../js/heat.js';
import { newItem } from '../js/plan.js';

const FT = 30.48, sec = (ft, ...shelves) => ({ w: ft * FT, shelves: shelves.map(ids => ({ h: 34, blocks: ids.map(([id, f, s]) => ({ id, f, ...(s ? { s } : {}) })) })) });
const store = () => {
  const plan = { w: 4000, d: 2000, items: [], notes: [] }, put = (kind, o) => plan.items.push(Object.assign(newItem(plan, kind), o));
  put('aisle', { name: 'Pop', x: 100, y: 100, n: 2, secW: 4 * FT, sides: 2, capA: true });
  put('aisle', { name: 'Ice', x: 800, y: 100, n: 1, secW: 4 * FT, sides: 2, look: 'freezer', shelves: 2 });
  put('cooler', { name: 'Glass', x: 1500, y: 100, n: 2 });
  return { id: 's3', name: 'T', plan, aisles: [
    { num: 1, name: 'Pop', sides: { A: [sec(4, [['pop', 1]], [['pop', 1]]), sec(4, [])], B: [sec(4, []), sec(4, [])] }, ends: { A: { sides: { A: [sec(4, [['pop', 1, 2]])] } } } },
    { num: 2, name: 'Ice', sides: { A: [sec(4, [['bun', 1]], [['pea', 3]])], B: [sec(4, [], [])] } }],
  cooler: { doors: [sec(2, []), sec(2, [['milk', 2]])] }, multideck: { sides: { A: [] } } };
};
const wide = id => (id === 'jug' ? 8 * FT : 5);
const sale = id => ({ pop: { money: 40, units: 20 }, bun: { money: 8, units: 4 }, pea: { money: 12, units: 6 }, milk: { money: 100, units: 25 } })[id];

test('sales go to the section a product stands in, shared by facings', () => {
  const z = heatOf(store(), sale, wide), at = t => z.find(x => x.title.startsWith(t));
  assert.equal(at('Pop · Side A, Section 1').money, 20); // 2 of its 4 facings, the endcap has the others
  assert.equal(z.find(x => x.sel === '.ecspot[data-end="1A"]').units, 10);
  assert.equal(z.reduce((t, x) => t + x.money, 0), 160); // nothing counted twice or lost
  assert.equal(at('Ice · Side A, Section 1').money, 12); // the freezer
  assert.equal(at('Ice · Side A, dry on top').money, 8);
  assert.equal(at('Glass, Door 2').money / at('Glass, Door 2').ft, 50);
  assert.equal(at('Pop · Side B, Section 2').items.length, 0);
});
test('a product that runs into the next section counts for both', () => {
  const st = store(); st.aisles[0].sides.B[0].shelves[0].blocks = [{ id: 'jug', f: 1 }];
  const z = heatOf(st, id => (id === 'jug' ? { money: 10, units: 2 } : sale(id)), wide).filter(x => x.title.startsWith('Pop · Side B'));
  assert.deepEqual(z.map(x => Math.round(x.money * 100) / 100), [5, 5]);
});
test('a promo endcap is left out', () => {
  const st = store(); st.aisles[0].ends.A.promo = true;
  const z = heatOf(st, sale, wide);
  assert.ok(!z.some(x => x.sel.includes('data-end="1A"')));
  assert.equal(z.find(x => x.title === 'Pop · Side A, Section 1').money, 40);
});
test('five steps with as many sections in each', () => {
  const v = [5, 1, 9, 3, 7, 2, 8, 4, 10, 6], cuts = cutsOf(v);
  assert.deepEqual([0, 1, 2, 3, 4].map(i => v.filter(x => stepOf(x, cuts) === i).length), [2, 2, 2, 2, 2]);
  assert.deepEqual(cutsOf([]), []);
});
