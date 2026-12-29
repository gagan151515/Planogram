import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameByType, carryNames, lookOf } from '../js/plan.js';

const aisle = (id, name, more = {}) => ({ id, kind: 'aisle', name, x: 0, y: 0, len: 366, dep: 122, n: 3, secW: 122, shelves: 5, sides: 2, v: false, ...more });
const items = () => [aisle('f1', 'Sauces (map 21)'), aisle('f2', 'Freezer', { y: 900 }), aisle('f3', 'Tea', { y: 1800 })];
const store = () => ({ plan: { items: items() }, planDraft: { items: items() }, aisles: items().map((it, i) => ({ num: i + 1, name: it.name })) });

test('an aisle that becomes a freezer is named after it, and gets its name back as a dry aisle', () => {
  const plan = { items: items() }, it = plan.items[0];
  assert.equal(nameByType(plan, it, 'frozen'), 'Freezer 2');
  assert.equal(lookOf(it), 'shelves'); // the new name alone must not turn the shelves into a glass-top freezer
  assert.equal(nameByType(plan, it, 'frozen'), '');
  assert.equal(nameByType(plan, it, 'dry'), 'Sauces (map 21)');
  assert.equal(nameByType(plan, it, 'dry'), '');
  assert.equal(nameByType(plan, plan.items[2], 'cooler'), 'Cooler');
});
test('a name or type changed in the draft shows on the store at once, sizes do not', () => {
  const st = store(), d = st.planDraft.items;
  assert.equal(carryNames(st), false);
  d[2].name = 'Frozen fruit'; d[2].goods = 'frozen'; d[2].len = 700; d[0].look = 'freezer'; d.reverse();
  assert.equal(carryNames(st), true);
  assert.deepEqual(st.aisles.map(a => a.name), ['Sauces (map 21)', 'Freezer', 'Frozen fruit']);
  assert.deepEqual([st.plan.items[2].goods, st.plan.items[2].len, lookOf(st.plan.items[2])], ['frozen', 366, 'shelves']);
  assert.equal(st.plan.items[0].goods, 'frozen');
  assert.equal(carryNames(st), false);
});
