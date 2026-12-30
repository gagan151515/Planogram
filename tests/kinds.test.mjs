import test from 'node:test';
import assert from 'node:assert/strict';
import { fixturesOf, findFixture, placedIn } from '../js/fixtures.js';
import { applyPlan, ADD, addItem, addKind, asKind, setKind, body, titleOf, buildStore, readPlan, lookOf } from '../js/plan.js';
import { endsOf } from '../js/ends.js';
import { emptyShelves } from '../js/placed.js';

test('another kind keeps the spot, the size and the name, and nothing else on the layout changes', () => {
  const box = { id: 'f1', kind: 'box', name: 'Back wall', x: 100, y: 2000, len: 1080, dep: 105, v: false };
  ADD.filter(([k]) => k !== 'bend').forEach(([k]) => {
    const plan = { w: 3000, d: 3000, items: [{ ...box }] }, md = Object.assign(addItem(plan, 'multideck'), { from: 1, had: 1 }), a = Object.assign(addItem({ items: [box, md] }, 'aisle'), { x: 1500 });
    plan.items.push(md, a);
    const was = JSON.stringify([md, a]), names = [md, a].map(o => titleOf(plan, o));
    const it = setKind(plan, plan.items[0], k), b = body(it);
    assert.equal(addKind(it), k);
    assert.deepEqual([b.x, b.y, Math.round(b.w), b.h, it.id, it.name], [100, 2000, 1080, 105, 'f1', box.name], k);
    assert.equal(JSON.stringify([md, a]), was);
    if (k !== 'cooler') assert.deepEqual([md, a].map(o => titleOf(plan, o)), names, k); // open coolers are counted after the last door
  });
  const open = asKind({ items: [box] }, box, 'multideck');
  assert.equal(open.n, 9);
});
test('an aisle that becomes a wall shelf keeps its products', () => {
  const plan = { w: 3000, d: 3000, items: [] }, it = Object.assign(addItem(plan, 'aisle'), { from: 1, name: 'Tea' }); plan.items.push(it);
  const sec = () => ({ w: it.secW, shelves: Array.from({ length: 5 }, () => ({ h: 34, blocks: [{ id: 'x', f: 1 }] })) });
  const st = { id: 's1', aisles: [{ num: 1, name: 'Tea', sides: { A: [sec(), sec(), sec()], B: [sec(), sec(), sec()] } }], cooler: { doors: [] }, multideck: { sides: { A: [] } } };
  setKind(plan, it, 'wall');
  const out = buildStore(st, plan).aisles[0];
  assert.equal(out.sides.A.flatMap(s => s.shelves.flatMap(sh => sh.blocks)).length, 15);
  assert.equal(out.sides.B.length, 0);
});
test('a Dairy & drinks cooler opens on its own in any store', () => {
  const plan = { w: 5000, d: 3000, items: [] }, add = (k, o) => { const it = Object.assign(addItem(plan, k), o); plan.items.push(it); return it; };
  add('multideck', { x: 0, n: 2 }); add('dairy', { x: 1000 }); add('multideck', { x: 3000, n: 1 });
  const st = { id: 's1', aisles: [], cooler: { doors: [] }, multideck: { sides: { A: [] } } };
  applyPlan(st, plan);
  st.multideck.sides.A[2].shelves[0].blocks.push({ id: 'milk', f: 1 });
  assert.deepEqual(fixturesOf(st).map(f => [f.path, f.look, f.secs().length]), [['multideck/1', 'fridge', 2], ['multideck/2', 'case', 9], ['multideck/3', 'fridge', 1]]);
  assert.equal(findFixture(st, 'multideck', 2).title, 'Dairy & drinks');
  assert.ok(findFixture(st, 'multideck', 2).secs()[0].shelves[0].blocks.length);
  assert.ok(placedIn(st, () => 10).has('milk'));
});
test('an open-top freezer is a freezer without lids, and another kind takes it off', () => {
  const st = { id: 's1', aisles: [], cooler: { doors: [] }, multideck: { sides: { A: [] } } };
  const read = open => readPlan(JSON.stringify({ w: 3000, d: 3000, items: [{ kind: 'aisle', name: '', look: 'freezer', open, x: 500, y: 500, n: 1, secW: 250, dep: 183, shelves: 1, capA: true, capB: true, capD: 76 }] }), st);
  const plan = read(true), it = plan.items[0];
  assert.equal(lookOf(it), 'freezer');
  assert.match(emptyShelves(it), /look-freezer open-top/);
  assert.doesNotMatch(emptyShelves(read(false).items[0]), /open-top/);
  applyPlan(st, plan);
  assert.ok(endsOf(st).every(e => e.ice && e.open));
  assert.equal(endsOf(st)[0].make().sides.A[0].shelves[0].h, it.shelfH);
  assert.equal(setKind(plan, it, 'aisle').open, undefined);
});
