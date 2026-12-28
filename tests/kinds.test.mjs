import test from 'node:test';
import assert from 'node:assert/strict';
import { fixturesOf, findFixture, placedIn } from '../js/fixtures.js';
import { applyPlan, ADD, addItem, addKind, asKind, setKind, body, titleOf, buildStore } from '../js/plan.js';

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
test('a Dairy & drinks cooler opens on its own in any store, and the other bays stay together', () => {
  const plan = { w: 5000, d: 3000, items: [] }, add = (k, o) => { const it = Object.assign(addItem(plan, k), o); plan.items.push(it); return it; };
  add('multideck', { x: 0, n: 2 }); add('dairy', { x: 1000 }); add('multideck', { x: 3000, n: 1 });
  const st = { id: 's1', aisles: [], cooler: { doors: [] }, multideck: { sides: { A: [] } } };
  applyPlan(st, plan);
  st.multideck.sides.A[2].shelves[0].blocks.push({ id: 'milk', f: 1 });
  assert.deepEqual(fixturesOf(st).map(f => [f.path, f.look, f.secs().length]), [['multideck', 'shelves', 3], ['multideck/2', 'case', 9]]);
  assert.equal(findFixture(st, 'multideck', 2).title, 'Dairy & drinks');
  assert.equal(findFixture(st, 'multideck', 3).path, 'multideck');
  assert.equal(findFixture(st, 'multideck', 0).path, 'multideck');
  assert.ok(placedIn(st, () => 10).has('milk'));
  assert.ok(!findFixture(st, 'multideck', 0).secs().some(s => s.shelves[0].blocks.length));
});
