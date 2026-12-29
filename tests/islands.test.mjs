import { test } from 'node:test';
import assert from 'node:assert/strict';
import { islandsOf, findIsland, measureNotes, sideNames, islandsOff } from '../js/islands.js';
import { frozenUnits, placedIn } from '../js/fixtures.js';
import { endsOf } from '../js/ends.js';
import { applyPlan, changes, newItem, lookOf, runLen, bounds, readPlan, dryTop, planText } from '../js/plan.js';
import { guesses, confirm } from '../js/guess.js';
import { overRows, cutRows } from '../js/flow.js';
import { planSvg } from '../js/planmap.js';
import { stepsOf } from '../js/autofill.js';

const width = () => 10;
const put = (plan, kind, o) => { const it = Object.assign(newItem(plan, kind), o); plan.items.push(it); return it; };
const block = (id, f = 1) => ({ id, f });
function store(id = 's3') {
  const plan = { w: 4000, d: 2000, items: [], notes: [] };
  put(plan, 'aisle', { name: 'Frozen island', x: 500, y: 300, n: 7, secW: 121.92, dep: 182.88, v: true, shelves: 2, shelfH: 34, sides: 2, capA: false, capB: false, from: 1 });
  put(plan, 'box', { name: 'Cheese island', x: 1500, y: 300, len: 426.72, dep: 182.88, v: false });
  put(plan, 'box', { name: 'Bakery', x: 2500, y: 300, len: 274.32, dep: 152.4, v: true });
  put(plan, 'box', { name: 'Bakery corner', x: 3000, y: 300 });
  const side = q => Array.from({ length: 7 }, (_, i) => ({ w: 121.92, shelves: [{ h: 34, blocks: [block(`d${q}${i}`, 12)] }, { h: 34, blocks: [block(`f${q}${i}`, 12)] }] }));
  return { id, name: 'Test', plan, aisles: [{ num: 1, name: 'Frozen island', sides: { A: side('A'), B: side('B') } }], cooler: { doors: [] }, multideck: { sides: { A: [] } } };
}
const idsIn = l => l.flatMap(s => s.shelves.flatMap(sh => sh.blocks.map(b => b.id)));

test('a frozen island becomes units with a sideways one on each end, and keeps every product', () => {
  const st = store(), it = st.plan.items[0], was = bounds(it), before = idsIn(Object.values(st.aisles[0].sides).flat()).sort();
  assert.equal(frozenUnits(st, width), true);
  assert.deepEqual([it.n, it.shelves, it.capA, it.capB], [3, 3, true, true]);
  const now = bounds(it);
  for (const k of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(was[k] - now[k]) < .01, k);
  const a = st.aisles[0], after = [...Object.values(a.sides).flat(), ...Object.values(a.ends).flatMap(e => e.sides.A)];
  assert.deepEqual(idsIn(after).sort(), before);
  Object.values(a.sides).flat().forEach(s => { assert.ok(s.shelves[2].blocks.every(b => b.id[0] === 'f')); assert.ok(s.shelves.slice(0, 2).every(sh => sh.blocks.every(b => b.id[0] === 'd'))); });
  assert.ok(Object.values(a.ends).every(e => idsIn(e.sides.A).every(id => id[0] === 'f')));
  assert.deepEqual(endsOf(st).map(e => [e.ice, e.title]), [[true, 'Frozen island · F-07'], [true, 'Frozen island · F-08']]);
});
test('that happens once, in every store, and never undoes a later choice', () => {
  const st = store(); frozenUnits(st, width);
  st.plan.items[0].shelves = 2; const was = JSON.stringify(st);
  assert.equal(frozenUnits(st, width), false); assert.equal(JSON.stringify(st), was);
  assert.equal(frozenUnits(store('s4'), width), true);
});
test('the layout file keeps the depth of the sideways units', () => {
  const st = store(); frozenUnits(st, width);
  const it = readPlan(JSON.stringify(st.plan), st).items[0];
  assert.equal(it.capD, 91.44); assert.ok(Math.abs(runLen(it) + 2 * it.capD - 853.44) < .01);
});
test('the cheese island and the bakery open with four sides of steps', () => {
  const st = store();
  assert.deepEqual(st.plan.items.map(lookOf), ['freezer', 'cheese', 'bakery', 'plain']);
  const [cheese, bakery] = islandsOf(st);
  const c = cheese.make().sides, b = bakery.make().sides;
  assert.deepEqual([c.A[0].shelves.length, b.A[0].shelves.length], [4, 5]);
  assert.deepEqual(c.C[0].shelves.map(sh => !!sh.dry), [true, false, false, false]);
  assert.deepEqual([c.A[0].w, c.C[0].w], [426.72, 182.88]);
  for (const s of [c.A[0], c.C[0], b.A[0], b.C[0]]) for (let i = 1; i < s.shelves.length; i++) assert.ok(s.shelves[i - 1].w < s.shelves[i].w);
  assert.deepEqual(sideNames(bakery.it).A, 'Left side');
  assert.equal(islandsOf(store('s4')).length, 2);
});
test('a step holds what fits its own width', () => {
  const s = findIsland(store(), store().plan.items[2].id).make().sides.A;
  const top = s[0].shelves[0];
  top.blocks = [block('x', Math.floor(top.w / 10) + 1)];
  assert.equal(overRows(s, width), 1);
  cutRows(s, width);
  assert.equal(top.blocks[0].f, Math.floor(top.w / 10));
  assert.deepEqual(stepsOf(s).map(x => x.w), s[0].shelves.map(sh => sh.w));
});
test('an island keeps its products while its box is on the layout, and its steps follow the size', () => {
  const st = store(), box = st.plan.items[1];
  const rec = islandsOf(st)[0].make(), top = rec.sides.A[0].shelves[0].w;
  rec.sides.A[0].shelves[3].blocks = [block('brie')];
  assert.ok(placedIn(st, width).has('brie')); assert.ok(!placedIn(st, width, rec.sides.A).has('brie'));
  const plan = JSON.parse(JSON.stringify(st.plan)); plan.items[1].len = box.len / 2;
  assert.equal(changes(st, plan, width).removed, 0);
  applyPlan(st, plan);
  assert.ok(Math.abs(islandsOf(st)[0].make().sides.A[0].shelves[0].w - top / 2) < .01);
  const gone = JSON.parse(JSON.stringify(st.plan)); gone.items.splice(1, 1);
  assert.equal(changes(st, gone, width).removed, 1);
  applyPlan(st, gone); assert.equal(st.islands, undefined);
});
test('the dry shelves lie inside their island on the plan', () => {
  const st = store(); frozenUnits(st, width);
  st.plan.items.slice(0, 2).forEach(it => { const t = dryTop(it), b = bounds(it); assert.ok(t.w > 0 && t.h > 0 && t.x > b.x && t.x + t.w < b.x + b.w); });
  assert.equal(dryTop(st.plan.items[2]), null);
});
test('every island gets one comment on what to measure, once', () => {
  const st = store(); st.planDraft = JSON.parse(JSON.stringify(st.plan)); frozenUnits(st, width);
  assert.equal(measureNotes(st), true);
  for (const p of [st.plan, st.planDraft]) assert.deepEqual(p.notes.map(n => n.to), p.items.slice(0, 3).map(i => i.id));
  assert.equal(new Set(st.plan.notes.map(n => n.id)).size, 3);
  assert.ok(st.plan.notes.every(n => n.text.length <= 1000));
  st.plan.notes = []; assert.equal(measureNotes(st), false); assert.equal(st.plan.notes.length, 0);
  assert.equal(measureNotes(store('s4')), true);
});
test('the lowest shelf of the cheese island is a well as wide as the island, also in a record made before', () => {
  const st = store(), low = r => r.sides.A[0].shelves[3], rec = islandsOf(st)[0].make();
  Object.assign(low(rec), { w: 342.72, h: 22, blocks: [block('brie')] });
  islandsOf(st)[0].make();
  assert.ok(Math.abs(low(rec).w - 414.72) < .01); assert.equal(low(rec).h, 30); assert.equal(low(rec).blocks.length, 1);
  low(rec).h = 22; delete low(rec).est; islandsOf(st)[0].make(); assert.equal(low(rec).h, 22); // a typed height stays
});

test('the ends of a frozen island are drawn as freezers, not as endcaps', () => {
  const st = store(); frozenUnits(st, width);
  const svg = planSvg(st.plan, 900, 600, 'Test', {});
  assert.deepEqual(svg.match(/>F-\d\d</g).sort(), [1, 2, 3, 4, 5, 6, 7, 8].map(n => `>F-0${n}<`));
  assert.deepEqual(endsOf(st).filter(e => e.ice).map(e => e.title).sort(), ['Frozen island · F-07', 'Frozen island · F-08']);
  assert.ok(!/>1(-E\d|[AB]-\d\d)</.test(svg));
  assert.match(planText('X', st.plan, 'ft'), /freezers turned sideways across the ends: top \+ bottom/);
});
test('the depth of the dry shelves on a frozen island is a guess until typed, and stays in the layout file', () => {
  const st = store(); frozenUnits(st, width);
  const it = st.plan.items[0]; assert.ok(guesses(st, it).includes('dryD'));
  it.dryD = 100; confirm(it, 'dryD');
  assert.ok(!guesses(st, it).includes('dryD')); assert.equal(Math.min(dryTop(it).w, dryTop(it).h), 100);
  const back = readPlan(JSON.stringify(st.plan), st).items[0];
  assert.equal(back.dryD, 100); assert.equal(back.sure.dryD, 100);
  it.dryL = 300; it.dryH = 40; it.shelfH = 60;
  assert.equal(Math.max(dryTop(it).w, dryTop(it).h), 300);
  const len = runLen(it); applyPlan(st, st.plan);
  const a = st.aisles[0].sides.A, last = a[0].shelves.length - 1;
  assert.ok(Math.abs(a.reduce((t, s) => t + s.w, 0) - len) < .01); // the freezers keep their own length
  a.forEach(s => s.shelves.forEach((sh, i) => { assert.equal(sh.h, i < last ? 40 : 60); assert.equal(sh.w, i < last ? 300 / a.length : undefined); }));
  assert.equal(readPlan(JSON.stringify(st.plan), st).items[0].dryL, 300);
  it.dep = 60; assert.equal(Math.min(dryTop(it).w, dryTop(it).h), 60); // never wider than the island
});
test('a fixture that is switched off takes no part, keeps its products, and starts off only once', () => {
  const st = store(), [cheese] = islandsOf(st), rec = cheese.make();
  rec.sides.A[0].shelves[1].blocks.push(block('brie'));
  st.planDraft = structuredClone(st.plan);
  assert.equal(islandsOff(st), true);
  assert.deepEqual([islandsOf(st).length, findIsland(st, cheese.id), placedIn(st, width).has('brie')], [0, undefined, false]);
  assert.equal(st.planDraft.items[1].idle, true);
  assert.ok(!st.plan.items[3].idle); // a plain box has no switch
  const svg = planSvg(st.plan, 1200, 725, 'x', {});
  assert.ok(!svg.includes('data-island') && svg.includes('CHEESE ISLAND · OFF'));
  assert.equal(readPlan(JSON.stringify(st.plan), st).items[1].idle, true);
  applyPlan(st, structuredClone(st.plan)); // Make final with the island off
  st.plan.items[1].idle = false;
  assert.equal(islandsOff(st), false);
  assert.ok(placedIn(st, width).has('brie'));
});
