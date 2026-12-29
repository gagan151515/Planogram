import { test } from 'node:test';
import assert from 'node:assert/strict';
import { glassFreezers, fixturesOf } from '../js/fixtures.js';

const items = () => [{ id: 'f1', kind: 'cooler', name: 'Glass cooler 2', n: 1 }, { id: 'f2', kind: 'multideck', name: 'Dairy & drinks', n: 1 }, { id: 'f3', kind: 'cooler', name: 'Frozen Foods', n: 1 }];
const store = id => ({ id, plan: { items: items() }, planDraft: { items: items() }, aisles: [], cooler: { doors: [{ zone: 'Chilled', shelves: [{ blocks: [{ id: 'p' }] }] }, { zone: 'Frozen', shelves: [] }] }, multideck: { sides: { A: [{ shelves: [] }] } } });

test('only the glass coolers of Pitt Meadows and Maple Ridge become freezers, once, and products stay', () => {
  const st = store('s3');
  assert.equal(glassFreezers(st), true);
  assert.deepEqual(fixturesOf(st).map(f => [f.title, f.it.goods]), [['Glass freezer 2', 'frozen'], ['Frozen Foods', 'frozen'], ['Dairy & drinks', undefined]]);
  assert.deepEqual([st.planDraft.items[0].name, st.cooler.doors[0].zone, st.cooler.doors[0].shelves[0].blocks.length], ['Glass freezer 2', 'Frozen', 1]);
  st.plan.items[0].goods = 'cooler';
  assert.equal(glassFreezers(st), false); // changed back by hand: it stays that way
  assert.equal(st.plan.items[0].goods, 'cooler');
  assert.deepEqual(['s4', 's5', 's1'].map(id => glassFreezers(store(id))), [true, true, false]);
});
test('a service counter that is off is left out, and the other coolers keep their numbers and sections', () => {
  const it = (id, name) => ({ id, kind: 'multideck', name, n: 1 }), A = [{ shelves: [] }, { shelves: [] }];
  const st = { ...store('s4'), plan: { items: [it('f1', 'Deli counter'), it('f2', 'Open cooler')] }, multideck: { sides: { A } } };
  st.plan.items.forEach(x => { x.idle = true; }); // an open cooler has no switch, so it stays
  const l = fixturesOf(st);
  assert.deepEqual(l.map(f => [f.title, f.no]), [['Open cooler', 2]]);
  assert.equal(l[0].secs()[0], A[1]);
});
