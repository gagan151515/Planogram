import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFrozen, iceCode, codeNo, parseLen, fmtLen, defaultPlan, buildStore, applyPlan, changes, newItem, placeFree, placeNext, turnItem, KINDS, problems, renumber, aislesOf, bounds, clampItem, gaps, solveRun, planText, readPlan, packPlan, unpackPlan, lockPlan, unlockPlan, lookOf, cornerPath, joinBend, aisleNo, sectionNo, bendFront, bendLen, turnPlan, entranceDown, caps, spotOf, endcapKey, titleOf, body, narrowCoolers } from '../js/plan.js';
import { fixturesOf, findFixture, placedIn, spotsIn, clearStore, setAbove } from '../js/fixtures.js';
import { endsOf, findEnd, setShelves, COLD } from '../js/ends.js';
import { planSvg } from '../js/planmap.js';
import { findPic } from '../js/sitepics.js';
import { totalH, moveShelf, setHeight, addShelf, dropShelf, copyHeights, eyeOf, openHeights } from '../js/heights.js';

const sec = (w, n, h, ids = []) => ({ w, shelves: Array.from({ length: n }, (_, i) => ({ h, blocks: ids[i] ? [{ id: ids[i], f: 1 }] : [] })) });
const store = () => ({
  id: 's3', name: 'Test',
  aisles: [1, 2, 3].map(num => ({ num, name: '', sides: { A: [sec(304.8, 5, 34, ['a' + num]), sec(304.8, 5, 34, [null, null, null, null, 'low' + num])], B: [sec(304.8, 5, 34), sec(304.8, 5, 34, ['b' + num])] } })),
  cooler: { doors: Array.from({ length: 6 }, (_, i) => ({ zone: 'Dairy', ...sec(76.2, 5, 40.1, ['d' + (i + 1)]) })) },
  multideck: { sides: { A: [sec(243.84, 5, 27.9, ['m1'])] } },
});
const width = () => 10;

test('measurements can be typed the way people write them', () => {
  const eq = (a, b) => assert.ok(Math.abs(a - b) < .001, `${a} is not ${b}`);
  eq(parseLen('12 ft'), 365.76); eq(parseLen("12'6\""), 381); eq(parseLen('12 ft 6 in'), 381); eq(parseLen('12’ 6”'), 381);
  eq(parseLen('48 in'), 121.92); eq(parseLen('380cm'), 380); eq(parseLen('3.8 m'), 380);
  eq(parseLen('4'), 121.92); eq(parseLen('4', 'cm'), 4); eq(parseLen('13', 'ft', true), 33.02);
  for (const bad of ['', 'abc', '-4', '4 x 5', '12 ft 6 m']) assert.equal(parseLen(bad), null, bad);
  assert.equal(fmtLen(381), '12 ft 6 in'); assert.equal(fmtLen(365.76), '12 ft'); assert.equal(fmtLen(33.02, 'ft', true), '13 in'); assert.equal(fmtLen(380, 'cm'), '380 cm');
  assert.equal(parseLen(fmtLen(381)), 381);
});

test('the starting layout fits the walls and changes no planogram', () => {
  const st = store(), p = defaultPlan(st), pr = problems(p);
  assert.deepEqual([pr.overlap.size, pr.outside.size], [0, 0]);
  const b = buildStore(st, p);
  assert.deepEqual([b.aisles, b.doors, b.bays], [st.aisles, st.cooler.doors, st.multideck.sides.A]);
});

test('removing an aisle keeps the products of the others with their aisle', () => {
  const st = store(), p = defaultPlan(st);
  p.items = p.items.filter(i => i !== aislesOf(p)[1]);
  assert.equal(changes(st, p, width).removed, 3);
  applyPlan(st, p);
  assert.deepEqual(st.aisles.map(a => [a.num, a.sides.A[0].shelves[0].blocks[0].id]), [[1, 'a1'], [2, 'a3']]);
  // the links are renewed, so making it final again changes nothing
  assert.equal(changes(st, st.plan, width).removed, 0);
  assert.deepEqual(buildStore(st, st.plan).aisles, st.aisles);
});

test('renumbering an aisle moves its products with it', () => {
  const st = store(), p = defaultPlan(st);
  renumber(p, aislesOf(p)[2], 1);
  applyPlan(st, p);
  assert.deepEqual(st.aisles.map(a => a.sides.A[0].shelves[0].blocks[0].id), ['a3', 'a1', 'a2']);
});

test('new sizes reach the shelves; fewer shelves or one side takes products off and is counted', () => {
  const st = store(), p = defaultPlan(st), a = aislesOf(p)[0];
  Object.assign(a, { n: 4, secW: 121.92, shelves: 4, shelfH: 40, sides: 1 });
  assert.equal(changes(st, p, width).removed, 2); // low1 on the 5th shelf, b1 on side B
  assert.equal(changes(st, p, () => 200).over, 0); // wider than a section, but it may cross into the next one
  assert.equal(changes(st, p, () => 500).over, 1); // wider than the whole side
  applyPlan(st, p);
  const A = st.aisles[0].sides.A;
  assert.deepEqual([A.length, A[0].w, A[3].w, A[0].shelves.length, A[3].shelves[0].h, st.aisles[0].sides.B.length], [4, 121.92, 121.92, 4, 40, 0]);
  assert.equal(st.aisles[1].sides.A[0].w, 304.8);
});

test('coolers share one run of doors, and each keeps its own', () => {
  const st = store(), p = defaultPlan(st);
  p.items.find(i => i.kind === 'cooler').n = 4;
  const c2 = newItem(p, 'cooler'); c2.n = 3; p.items.push(c2);
  applyPlan(st, p);
  const ids = () => st.cooler.doors.map(d => (d.shelves[0].blocks[0] || {}).id);
  assert.deepEqual(ids(), ['d1', 'd2', 'd3', 'd4', undefined, undefined, undefined]);
  st.cooler.doors[4].shelves[0].blocks.push({ id: 'new', f: 1 });
  st.plan.items.find(i => i.kind === 'cooler').n = 2;
  applyPlan(st, st.plan);
  assert.deepEqual(ids(), ['d1', 'd2', 'new', undefined, undefined]);
});

test('a new fixture lands on clear floor, and moving keeps it (with its endcaps) inside', () => {
  const st = store(), p = defaultPlan(st); p.w += 600;
  const it = newItem(p, 'aisle'); placeFree(p, it); p.items.push(it);
  assert.equal(problems(p).overlap.size, 0);
  it.x = -500; it.y = 99999; clampItem(p, it);
  const b = bounds(it);
  assert.ok(b.x === 0 && Math.abs(b.y + b.h - p.d) < .001);
});

test('gaps measure the clear floor to the next fixture', () => {
  const st = store(), p = defaultPlan(st), g = gaps(p, aislesOf(p)[1]);
  assert.deepEqual(g.slice(0, 2).map(x => Math.round(x.len)), [152, 152]); // 5 ft walkways
});

test('of length, sections and section width, the two typed last win', () => {
  const type = (it, ...steps) => { let last; for (const [f, v] of steps) { Object.assign(it, solveRun(it, f, v, last)); last = f; } return [it.n, it.secW]; };
  const a = () => ({ n: 3, secW: 300 });
  assert.deepEqual(type(a(), ['len', 720], ['n', 6]), [6, 120]);
  assert.deepEqual(type(a(), ['len', 720], ['secW', 120]), [6, 120]);
  assert.deepEqual(type(a(), ['n', 6], ['len', 720]), [6, 120]);
  assert.deepEqual(type(a(), ['secW', 120], ['n', 6]), [6, 120]);
  assert.deepEqual(type(a(), ['n', 5]), [5, 300]);
  assert.deepEqual(type(a(), ['len', 900]), [3, 300]);
});

test('notes are kept when final and are in the copied text with where they are', () => {
  const st = store(), p = defaultPlan(st), b = bounds(aislesOf(p)[1]);
  p.notes = [{ id: 'n1', x: b.x + 10, y: b.y + 10, text: 'Aisle is 23 ft\nnot 30' }];
  applyPlan(st, p);
  assert.equal(st.plan.notes.length, 1);
  assert.match(planText('X', st.plan, 'ft'), /Note 1 \(about Aisle 2\), .* from top wall: Aisle is 23 ft \/ not 30$/);
});

test('a layout file is cleaned, linked by number, and junk is refused', () => {
  const st = store(), p = defaultPlan(st); p.notes = [{ id: 'zz', x: 5, y: 5, text: 'hi' }];
  const back = readPlan(JSON.stringify(p), st);
  assert.deepEqual(buildStore(st, back).aisles, st.aisles);
  assert.deepEqual(buildStore(st, back).doors, st.cooler.doors);
  assert.equal(back.notes[0].text, 'hi');
  const odd = readPlan(JSON.stringify({ w: 1000, d: 1000, items: [{ kind: 'constructor' }, null, { kind: 'aisle', n: 1e9, x: 'a', evil: 1 }] }), st);
  assert.deepEqual([odd.items.length, odd.items[0].n, odd.items[0].x, 'evil' in odd.items[0]], [1, 60, 0, false]);
  const g = readPlan(JSON.stringify({ w: 1000, d: 1000, items: ['frozen', 'junk'].map(goods => ({ kind: 'aisle', goods })) }), st);
  assert.deepEqual(g.items.map(i => i.goods), ['frozen', undefined]); // Dry, Cooler or Frozen stays with the aisle
  for (const bad of ['[]', 'null', '{}', 'nope']) assert.throws(() => readPlan(bad, st));
});

test('a layout survives the trip through a link', async () => {
  const p = defaultPlan(store()); p.notes = [{ id: 'n1', x: 5, y: 5, text: 'Helmi’s 5 ft' }];
  const code = await packPlan(p);
  assert.match(code, /^[\w-]+$/);
  assert.deepEqual(JSON.parse(await unpackPlan(code)), p);
  await assert.rejects(unpackPlan('nonsense!'));
});

test('a locked layout opens only with its key', async () => {
  const p = defaultPlan(store()), key = 'AAAAAAAAAAAAAAAAAAAAAA';
  const text = await lockPlan(p, key);
  assert.deepEqual(JSON.parse(await unlockPlan(text, key)), p);
  await assert.rejects(unlockPlan(text, 'BAAAAAAAAAAAAAAAAAAAAA'));
});

test('every endcap starts regular, and only the picked one is promo', () => {
  const st = store(), all = endsOf(st);
  assert.deepEqual(all.map(e => e.key), ['1A', '1B', '2A', '2B', '3A', '3B']);
  assert.ok(all.every(e => !e.rec));
  findEnd(st, '2B').make().promo = true;
  assert.deepEqual(endsOf(st).filter(e => e.rec && e.rec.promo).map(e => e.key), ['2B']);
});

test('endcap planograms stay with their aisle and stand through a new layout', () => {
  const st = store(), put = (key, id) => { findEnd(st, key).make().sides.A[0].shelves[0].blocks.push({ id, f: 1 }); };
  const p = defaultPlan(st), own = newItem(p, 'endcap'); placeFree(p, own); p.items.push(own);
  applyPlan(st, p);
  put('1A', 'x'); put('E1', 'y');
  const q = JSON.parse(JSON.stringify(st.plan));
  renumber(q, aislesOf(q)[0], 3);
  assert.equal(changes(st, q, width).removed, 0);
  const lost = JSON.parse(JSON.stringify(q)); lost.items = lost.items.filter(it => it.kind !== 'endcap');
  assert.equal(changes(st, lost, width).removed, 1);
  applyPlan(st, q);
  assert.equal(findEnd(st, '3A').rec.sides.A[0].shelves[0].blocks[0].id, 'x');
  assert.equal(findEnd(st, 'E1').rec.sides.A[0].shelves[0].blocks[0].id, 'y');
  assert.equal(findEnd(st, '1A').rec, null);
});

test('an endcap can get more or fewer shelves, but never drops products', () => {
  const rec = findEnd(store(), '1A').make(), shelves = () => rec.sides.A[0].shelves;
  assert.equal(setShelves(rec, 8), true); assert.equal(shelves().length, 8);
  shelves()[6].blocks.push({ id: 'x', f: 1 });
  assert.equal(setShelves(rec, 5), false); assert.equal(shelves().length, 8);
  assert.equal(setShelves(rec, 7), true); assert.equal(shelves().length, 7);
});

const pitt = () => { // two coolers, a fridge, a deli counter and a frozen island
  const st = store(), p = defaultPlan(st);
  p.items = p.items.filter(it => it.kind !== 'cooler' && it.kind !== 'multideck');
  [['cooler', 'Frozen Foods', 3], ['cooler', '', 5], ['multideck', 'Dairy', 9], ['multideck', 'Deli counter', 3]].forEach(([kind, name, n]) => { const it = newItem(p, kind); Object.assign(it, { name, n }); p.items.push(it); });
  Object.assign(aislesOf(p)[2], { name: 'Frozen island', shelves: 2 });
  applyPlan(st, p);
  return st;
};

test('each cooler and fridge opens with exactly the sections it has on the map', () => {
  const st = pitt(), f = fixturesOf(st);
  assert.deepEqual(f.map(x => [x.path, x.title, x.look, x.secs().length]), [['cooler/1', 'Frozen Foods', 'glass', 3], ['cooler/2', 'Cooler 2', 'glass', 5], ['multideck/1', 'Dairy', 'case', 9], ['multideck/2', 'Deli counter', 'counter', 3]]);
  assert.deepEqual(st.plan.items.filter(it => it.kind === 'cooler' || it.kind === 'multideck').map(it => codeNo(st.plan, it)), [5, 4, 9, 18]); // Frozen Foods is F-05, after the 4 units of the island. The others are C and no code comes twice
  assert.equal(f[1].secs()[0], st.cooler.doors[3]);
  assert.equal(f[3].secs()[2], st.multideck.sides.A[11]);
  assert.equal(findFixture(st, 'cooler', 9), undefined);
  assert.deepEqual(fixturesOf(store()).map(x => x.path), ['cooler', 'multideck']);
});

test('the look follows the name until one is picked, and a layout file keeps the pick', () => {
  const st = pitt(), it = aislesOf(st.plan)[2];
  assert.equal(lookOf(it), 'freezer');
  it.look = 'shelves';
  assert.equal(lookOf(it), 'shelves');
  assert.equal(aislesOf(readPlan(JSON.stringify(st.plan), st))[2].look, 'shelves');
  it.look = 'constructor';
  assert.equal(lookOf(it), 'freezer');
  assert.equal(aislesOf(readPlan(JSON.stringify(st.plan), st))[2].look, undefined);
});

test('shelves above a freezer come and go at the top, and the freezer keeps its products', () => {
  const st = pitt(), a = st.aisles[2], well = () => a.sides.A[0].shelves.at(-1).blocks;
  well().push({ id: 'x', f: 1 });
  assert.equal(setAbove(a, 2), true);
  assert.deepEqual([a.sides.A[0].shelves.length, a.sides.B[0].shelves.length, well()[0].id], [3, 3, 'x']);
  a.sides.B[0].shelves[0].blocks.push({ id: 'y', f: 1 });
  assert.equal(setAbove(a, 1), false); assert.equal(a.sides.A[0].shelves.length, 3);
  const p = JSON.parse(JSON.stringify(st.plan)); aislesOf(p)[2].shelves = 4;
  assert.equal(buildStore(st, p).aisles[2].sides.A[0].shelves.at(-1).blocks[0].id, 'x');
});

test('every store opens its coolers, fridges and freezers the same way', () => {
  for (const id of ['s1', 's2', 's3', 's4', 's5', 's6']) {
    const st = pitt(); st.id = id;
    assert.deepEqual(fixturesOf(st).map(x => [x.path, x.look, x.secs().length]), [['cooler/1', 'glass', 3], ['cooler/2', 'glass', 5], ['multideck/1', 'case', 9], ['multideck/2', 'counter', 3]]);
  }
  assert.deepEqual(fixturesOf({ ...store(), id: 's2' }).map(x => [x.path, x.look]), [['cooler', 'glass'], ['multideck', 'fridge']]); // no layout yet
});

test('heights nobody measured show as unknown once, and what is typed later stays', () => {
  const st = { ...store(), id: 's1' }, sh = st.aisles[0].sides.A[0].shelves, h = sh[0].h;
  assert.equal(openHeights(st), true);
  assert.ok(st.aisles.every(a => Object.values(a.sides).flat().every(s => s.shelves.every(x => x.est === 'none')))); assert.equal(sh[0].h, h);
  delete sh[0].est;
  assert.equal(openHeights(st), false); assert.equal(sh[0].est, undefined);
  assert.equal(openHeights({ ...store(), id: 's4', plan: defaultPlan(store()) }), false);
});

test('a moved shelf takes its space from the one below, and stops at the products', () => {
  const tall = () => 25, s = { w: 121.92, shelves: [{ h: 30, blocks: [], est: true }, { h: 40, blocks: [{ id: 'a', f: 1 }] }, { h: 50, blocks: [] }] };
  assert.equal(moveShelf(s, 0, 5.08, tall), true);
  assert.ok(Math.abs(s.shelves[0].h - 35.56) < .7 && Math.abs(totalH(s) - 120) < .001 && !s.shelves[0].est);
  moveShelf(s, 0, 999, tall);
  assert.ok(Math.abs(s.shelves[1].h - 25) < .001);
  assert.equal(moveShelf(s, 2, 5, tall), false); // the lowest shelf stays put
  assert.equal(setHeight(s, 1, 20, tall), 25); assert.equal(setHeight(s, 1, 33, tall), 0); assert.equal(s.shelves[1].h, 33);
});

test('shelves are added and taken out without losing space or products', () => {
  const s = sec(121.92, 3, 40, [null, 'a']), one = () => 10;
  assert.equal(addShelf(s, one), true); assert.equal(s.shelves.length, 4); assert.equal(totalH(s), 120);
  const at = s.shelves.findIndex(sh => sh.blocks.length);
  assert.equal(dropShelf(s, at), false); assert.equal(dropShelf(s, 3), false);
  assert.equal(dropShelf(s, 0), true); assert.equal(totalH(s), 120); assert.equal(s.shelves.length, 3);
});

test('heights copy to the other sections, except where products would not fit', () => {
  const a = sec(121.92, 2, 20), b = sec(121.92, 4, 40), c = sec(121.92, 4, 40, [null, null, null, 'x']), d = sec(121.92, 2, 40, ['y']);
  assert.equal(copyHeights(a, [a, b, c, d], () => 30), 2);
  assert.deepEqual([b, c, d].map(s => s.shelves.map(sh => sh.h)), [[20, 20], [40, 40, 40, 40], [40, 40]]);
});

test('own shelf heights come in with a layout once, and stay when it is made final again', () => {
  const st = { ...store(), id: 's5' }, p = defaultPlan(st), it = aislesOf(p)[1];
  st.aisles[1].sides.A = [sec(304.8, 5, 34), sec(304.8, 5, 34)];
  it.heights = { A: [[20, 30, 45], null], B: [[25, 25], [9, 9]] };
  openHeights(st);
  const p2 = readPlan(JSON.stringify(p), st);
  assert.deepEqual(aislesOf(p2)[1].heights, it.heights);
  applyPlan(st, p2);
  const hs = q => st.aisles[1].sides[q].map(s => s.shelves.map(sh => sh.h));
  assert.deepEqual(hs('A'), [[20, 30, 45], [34, 34, 34, 34, 34]]);
  assert.deepEqual(hs('B'), [[25, 25], [34, 34, 34, 34, 34]]); // the second one holds a product
  assert.equal(aislesOf(st.plan)[1].heights, undefined);
  const est = q => st.aisles[1].sides[q].map(s => s.shelves[0].est);
  assert.deepEqual([est('A'), est('B')], [['photo', 'none'], ['photo', 'none']]);
  delete st.aisles[1].sides.A[1].shelves[0].est; // measured
  const again = JSON.parse(JSON.stringify(st.plan)); aislesOf(again)[1].n = 3;
  applyPlan(st, again);
  assert.deepEqual(hs('A').slice(0, 2), [[20, 30, 45], [34, 34, 34, 34, 34]]); assert.equal(hs('A').length, 3);
  assert.deepEqual(est('A'), ['photo', undefined, 'none']); // what was measured stays measured
});

test('corner shelves are read for the store that has them, and point at their corner', () => {
  const st = { ...store(), id: 's5' }, p = defaultPlan(st), it = { ...newItem(p, 'corner'), len: 150, dep: 90, at: 'br', front: 'curved', shelves: 7 };
  p.items.push(it);
  const back = readPlan(JSON.stringify(p), st).items.at(-1);
  assert.deepEqual([back.kind, back.len, back.dep, back.at, back.front, back.shelves], ['corner', 150, 90, 'br', 'curved', 7]);
  it.at = '"><script>'; it.front = 'toString';
  const bad = readPlan(JSON.stringify(p), st).items.at(-1);
  assert.deepEqual([bad.at, bad.front], ['tl', 'straight']);
  assert.ok(!readPlan(JSON.stringify(p), store()).items.some(i => i.kind === 'corner')); // the other stores skip them
  assert.equal(cornerPath({ at: 'tl', front: 'straight' }, 0, 0, 40, 20), 'M0,0 L40,0 L0,20 Z');
  assert.equal(cornerPath({ at: 'br', front: 'curved' }, 0, 0, 40, 20), 'M40,20 L0,20 L0,10 Q30,10 30,0 L40,0 Z');
});

test('locked photo bytes open with the right key only', async () => {
  const { lockBytes, unlockBytes } = await import('../js/plan.js');
  const key = 'AAAAAAAAAAAAAAAAAAAAAA', b = new Uint8Array([1, 2, 3, 255]), c = await lockBytes(b, key);
  assert.deepEqual([...await unlockBytes(c, key)], [...b]);
  await assert.rejects(unlockBytes(c, 'BAAAAAAAAAAAAAAAAAAAAA'));
});

test('a note finds its own photo, also when two notes say the same', () => {
  const list = [{ note: 'How many?', at: [100, 100] }, { note: 'How many?', at: [900, 100] }, { note: 'Size?' }];
  assert.equal(findPic(list, { text: 'How many?', x: 850, y: 90 }), 1);
  assert.equal(findPic(list, { text: 'How many?', x: 120, y: 90 }), 0);
  assert.equal(findPic(list, { text: 'Size?', x: 5, y: 5 }), 2);
  assert.equal(findPic(list, { text: 'Other', x: 5, y: 5 }), -1);
});

test('eye level follows the real heights', () => {
  assert.deepEqual(eyeOf(sec(121.92, 5, 34)), [2, 1]);
  assert.deepEqual(eyeOf({ w: 121.92, shelves: [{ h: 40, blocks: [] }, { h: 20, blocks: [] }, { h: 90, blocks: [] }] }), [1, 0]);
});

test('a layout is turned until its entrance is at the bottom, and nothing else about it changes', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < .01, `${a} is not ${b}`);
  for (const quarters of [1, 2, 3]) {
    const right = defaultPlan(store());
    right.notes = [{ id: 'n1', x: 200, y: 300, text: 'How many?' }];
    const p = JSON.parse(JSON.stringify(right));
    assert.equal(entranceDown(p), false);
    for (let i = 0; i < quarters; i++) turnPlan(p);
    assert.equal(problems(p).overlap.size + problems(p).outside.size, 0);
    assert.equal(entranceDown(p), true);
    assert.equal(p.turns, 0);
    p.items.forEach((it, i) => { const o = right.items[i]; near(it.x, o.x); near(it.y, o.y); assert.deepEqual({ ...it, x: 0, y: 0 }, { ...o, x: 0, y: 0 }); });
    near(p.notes[0].x, 200); near(p.notes[0].y, 300);
  }
});

test('after a half turn each aisle side, end and planogram is still the same one', () => {
  const st = store();
  applyPlan(st, defaultPlan(st));
  const it = aislesOf(st.plan)[0], old = caps(it)[0], before = JSON.stringify(st.aisles), { w, d } = st.plan;
  assert.equal(findEnd(st, '1A').title, 'Aisle 1 · top end');
  turnPlan(st.plan);
  assert.equal(findEnd(st, '1A').title, 'Aisle 1 · right end');
  turnPlan(st.plan);
  assert.equal(findEnd(st, '1A').title, 'Aisle 1 · bottom end');
  const now = caps(it).find(c => c.end === 'A');
  assert.ok(Math.abs(now.x - (w - old.x - old.w)) < .01 && Math.abs(now.y - (d - old.y - old.h)) < .01);
  const map = planSvg(st.plan, 1000, 760, 'Test', {}), x = q => +map.match(new RegExp(`<rect x="([\\d.]+)"[^>]*data-side="${q}"`))[1];
  assert.ok(x('A') > x('B')); // side A was on the left
  assert.equal(JSON.stringify(st.aisles), before);
  applyPlan(st, st.plan); // made final again
  assert.equal(findEnd(st, '1A').title, 'Aisle 1 · bottom end');
});

test('notes with the same text keep their own photo when the layout is turned', () => {
  const p = defaultPlan(store()), ask = 'How many sections?';
  p.notes = [{ id: 'n1', x: 100, y: 900, text: ask }, { id: 'n2', x: 1500, y: 950, text: ask }];
  const list = [{ note: ask, at: [1500, 950] }, { note: ask, at: [100, 900] }];
  for (let i = 0; i < 4; i++) { assert.deepEqual(p.notes.map(n => findPic(list, n, p)), [1, 0]); turnPlan(p); }
});

test('a note points at its own spot, else at the one of its photo, else at the nearest fixture', () => {
  const p = defaultPlan(store()), door = p.items.find(i => i.kind === 'entrance'), a2 = aislesOf(p)[1];
  const n = { id: 'n1', x: 10, y: 10, text: 'Hm' };
  assert.equal(spotOf(p, n).it.kind, 'cooler');
  assert.equal(spotOf(p, n, { to: a2.id, is: 'Aisle 2' }).it, a2);
  assert.equal(spotOf(p, n, { to: door.id, is: 'Aisle 2' }).it, a2); // saved layout with other ids: go by the title
  assert.equal(spotOf(p, n, { to: 'store' }), null);
  assert.equal(spotOf(p, { ...n, to: door.id }, { to: a2.id, is: 'Aisle 2' }).it, door);
  assert.deepEqual(spotOf(p, { ...n, to: [5, 6] }), { x: 5, y: 6 });
  p.notes = [{ ...n, to: [5, 6] }];
  const q = { to: [5, 6] };
  assert.match(planText('T', p, 'cm'), /Note 1, 5 cm from left wall, 6 cm from top wall: Hm/);
  turnPlan(p); turnPlan(p);
  assert.deepEqual(spotOf(p, p.notes[0]), { x: p.w - 5, y: p.d - 6 });
  assert.deepEqual(spotOf(p, n, q), { x: p.w - 5, y: p.d - 6 });
});

test('four turns bring any fixture back, and each turn keeps its middle', () => {
  const p = defaultPlan(store()); p.w = p.d = 6000;
  for (const kind of Object.keys(KINDS)) {
    const it = newItem(p, kind); it.x = it.y = 2500; p.items.push(it);
    const was = structuredClone(it), a = bounds(it);
    turnItem(p, it);
    const b = bounds(it);
    assert.ok(Math.abs(a.w - b.h) < .01 && Math.abs(a.h - b.w) < .01, kind);
    for (let i = 0; i < 3; i++) turnItem(p, it);
    assert.ok(Math.abs(it.x - was.x) < .01 && Math.abs(it.y - was.y) < .01, kind);
    assert.deepEqual({ ...it, x: 0, y: 0 }, { ...was, x: 0, y: 0 });
  }
});

test('a copy goes right beside its original, on clear floor, turned the same way', () => {
  const p = defaultPlan(store()); p.w = p.d = 3000; p.items = [];
  const a = newItem(p, 'checkout'); a.x = a.y = 1000; a.v = true; p.items.push(a);
  for (let i = 0; i < 6; i++) {
    const c = { ...structuredClone(a), id: 'c' + i };
    placeNext(p, c, a); p.items.push(c);
    if (!i) assert.ok(c.y === a.y && c.x > a.x && c.x - a.x < 400);
    assert.equal(c.v, true);
  }
  assert.equal(problems(p).overlap.size + problems(p).outside.size, 0);
});

test('a cooler endcap is 4 ft wide, with its own number and its own shelves', () => {
  const st = store(), p = defaultPlan(st);
  const add = (kind, x) => { const it = Object.assign(newItem(p, kind), { x, y: p.d - 120 }); p.items.push(it); return it; };
  const plain = add('endcap', 20), a = add('coldcap', 200), b = add('coldcap', 420);
  assert.deepEqual([body(a).w, body(a).h, a.face], [121.92, 91, 'b']);
  assert.deepEqual([plain, a, b].map(i => endcapKey(p, i)), ['E1', 'CE1', 'CE2']);
  assert.equal(titleOf(p, b), 'Cooler endcap 2');
  applyPlan(st, p);
  const end = findEnd(st, 'CE2'), rec = end.make(), sec = rec.sides.A[0];
  assert.ok(end.cold && !findEnd(st, 'E1').cold);
  assert.deepEqual([sec.w, sec.shelves.map(s => s.h)], [121.92, COLD.spaces]);
  assert.ok(COLD.deck + COLD.spaces.reduce((t, h) => t + h, 0) < COLD.h);
  sec.shelves[0].blocks.push({ id: 'cola', f: 2 });
  // taking the first one off the layout keeps the drinks with the second, which is number 1 from then on
  const next = JSON.parse(JSON.stringify(st.plan));
  next.items = next.items.filter(i => i.id !== a.id);
  applyPlan(st, next);
  assert.equal(findEnd(st, 'CE1').rec.sides.A[0].shelves[0].blocks[0].id, 'cola');
  assert.equal(findEnd(st, 'CE2'), undefined);
});

test('a cooler endcap from before is made 4 ft around its middle and keeps every product', () => {
  const st = store(), p = defaultPlan(st), at = (x, o) => { const it = Object.assign(newItem(p, 'coldcap'), { x, y: 900, len: 187.5 }, o); p.items.push(it); return it; };
  at(200); at(500, { v: true }); at(900, { sure: { len: 187.5 } }); applyPlan(st, p);
  const recs = ['CE1', 'CE2', 'CE3'].map(k => findEnd(st, k).make());
  assert.equal(recs[0].sides.A[0].w, 187.5);
  recs[0].sides.A[0].shelves[0].blocks.push({ id: 'cola', f: 25 });
  assert.equal(narrowCoolers(st), true); assert.equal(narrowCoolers(st), false);
  const [a, b, c] = st.plan.items.filter(i => i.kind === 'coldcap');
  assert.deepEqual([a.len, a.x + a.len / 2, b.y + b.len / 2, c.len], [121.92, 200 + 187.5 / 2, 900 + 187.5 / 2, 187.5]);
  assert.deepEqual(recs.map(r => r.sides.A[0].w), [121.92, 121.92, 187.5]);
  assert.deepEqual(recs[0].sides.A[0].shelves[0].blocks, [{ id: 'cola', f: 25 }]);
  // a width typed on the layout goes to its shelves
  const next = JSON.parse(JSON.stringify(st.plan)); next.items.find(i => i.id === a.id).len = 130; applyPlan(st, next);
  assert.equal(findEnd(st, 'CE1').rec.sides.A[0].w, 130);
  assert.equal(findEnd(st, 'CE1').rec.sides.A[0].shelves[0].blocks[0].f, 25);
});

test('the open side of a cooler endcap turns with it and survives a layout file', () => {
  const st = store(), p = defaultPlan(st), it = newItem(p, 'coldcap');
  Object.assign(it, { x: 900, y: p.d - 300 }); p.items.push(it);
  const seen = [];
  for (let i = 0; i < 4; i++) { turnItem(p, it); seen.push(it.face + (it.v ? '|' : '-')); }
  assert.deepEqual(seen, ['l|', 't-', 'r|', 'b-']);
  turnPlan(p); assert.equal(it.face, 'l');
  assert.equal(readPlan(JSON.stringify(p), st).items.find(i => i.kind === 'coldcap').face, 'l');
  assert.match(planText('Test', p, 'ft'), /Cooler endcap 1: .*open to the left/);
  assert.match(planSvg(p, 900, 600, 'Test', {}), />CE1</);
});

test('every shelf of a store shares one list of placed products, only a promo endcap stays out', () => {
  const st = store(), p = defaultPlan(st);
  p.items.push(Object.assign(newItem(p, 'coldcap'), { x: 200, y: p.d - 120 })); applyPlan(st, p);
  const idsOf = l => l.flatMap(s => s.shelves.flatMap(sh => sh.blocks.map(b => b.id)));
  assert.deepEqual([...placedIn(st, width)].sort(), [...new Set([...st.aisles.flatMap(a => Object.values(a.sides).flatMap(idsOf)), ...idsOf(st.cooler.doors), ...idsOf(st.multideck.sides.A)])].sort());
  const cold = findEnd(st, 'CE1').make().sides.A; cold[0].shelves[0].blocks.push({ id: 'cola', f: 1 });
  const end = endsOf(st).find(e => !e.cold).make(); end.sides.A[0].shelves[0].blocks.push({ id: 'chips', f: 1 });
  assert.ok(placedIn(st, width).has('cola') && placedIn(st, width).has('chips'));
  assert.equal(placedIn(st, width, cold).has('cola'), false);
  assert.equal(placedIn(st, width, st.cooler.doors).has('d1'), false);
  end.promo = true; assert.equal(placedIn(st, width).has('chips'), false);
});

test('clearing a store empties every shelf and can be undone while it is still empty', () => {
  const st = store(), p = defaultPlan(st);
  p.items.push(Object.assign(newItem(p, 'coldcap'), { x: 200, y: p.d - 120 })); applyPlan(st, p);
  findEnd(st, 'CE1').make().sides.A[0].shelves[0].blocks.push({ id: 'cola', f: 1 });
  const promo = endsOf(st).find(e => !e.cold).make(); promo.promo = true; promo.sides.A[0].shelves[0].blocks.push({ id: 'chips', f: 1 });
  const was = JSON.stringify(st), c = clearStore(st);
  assert.deepEqual([spotsIn(st), placedIn(st, width).size, promo.sides.A[0].shelves[0].blocks.length], [0, 0, 1]);
  st.aisles[0].sides.A[0].shelves[0].blocks.push({ id: 'new', f: 1 }); assert.equal(c.undo(), false); // new work is never overwritten
  st.aisles[0].sides.A[0].shelves[0].blocks = []; assert.equal(c.undo(), true);
  assert.equal(JSON.stringify(st), was);
});

test('in the editor every aisle and cooler has a label to type on, also boxed in or without a name', () => {
  const plan = { w: 1000, d: 700, items: [] };
  // rows with no floor between them, and one aisle standing free
  for (let i = 0; i < 5; i++) plan.items.push({ ...newItem(plan, 'aisle'), id: 'r' + i, name: '', sides: 2, capA: false, capB: false, v: false, x: 0, y: i * 121.92, n: 8, secW: 125, dep: 121.92 });
  const svg = edit => planSvg(plan, 900, 600, 'Test', { edit, unit: 'ft' });
  plan.items.forEach(i => assert.ok(svg(true).includes(`data-lab="${i.id}"`), i.id));
  assert.ok(svg(true).includes('TYPE A NAME'));
  assert.ok(!svg(false).includes('TYPE A NAME'), 'not on the store map');
});

test('a label stands beside its cooler, never on it, also in the cut out corner of an area', () => {
  // a back room with a step cut out of its lower left corner, and a cooler in that corner
  const plan = { w: 2000, d: 1500, items: [] };
  const room = { ...newItem(plan, 'box'), id: 'room', name: 'Back room', v: false, x: 0, y: 0, len: 2000, dep: 700, shape: [[0, 0], [1, 0], [1, 1], [.5, 1], [.5, .5], [0, .5]].map(([x, y]) => ({ x, y })) };
  const cold = { ...newItem(plan, 'cooler'), id: 'cold', name: 'Glass cooler', v: false, x: 300, y: 350, n: 4, secW: 100, dep: 90 };
  plan.items.push(room, cold);
  const svg = planSvg(plan, 1000, 800, 'Test', { edit: true, unit: 'ft' }), at = svg.match(/translate\(([\d.]+),([\d.]+)\)[^>]*><g data-lab="cold"/);
  const k = Math.min(948 / 2000, 748 / 1500), y = ((800 - 1500 * k) / 2) + 350 * k;
  assert.ok(+at[2] > y + 90 * k && +at[2] < y + 90 * k + 15, 'right below the cooler');
});

test('a shelf around a corner joins two wall shelves, turns, and gets a planogram as wide as its front', () => {
  const st = store(), p = { w: 2000, d: 2000, items: [], notes: [] }, wall = o => { const it = Object.assign(newItem(p, 'aisle'), { sides: 1, capA: false, capB: false, dep: 60, secW: 120, n: 1, shelves: 6 }, o); p.items.push(it); return it; };
  wall({ v: false, n: 4, x: 1000, y: 70, from: 1 }); const side = wall({ v: true, x: 1520, y: 180, from: 2 }); // ends at 1480; back at 1580
  const it = newItem(p, 'bend');
  assert.ok(joinBend(p, it)); p.items.push(it);
  assert.deepEqual([it.at, it.x, it.y, it.secW, it.dep, it.a, it.b, it.shelves], ['tr', 1480, 70, 100, 110, 60, 60, 6]);
  const f = bendFront(it); // from the front of the one shelf to the front of the other
  assert.deepEqual([f[0], f.at(-1)], [{ x: 1480, y: 130 }, { x: 1520, y: 180 }]);
  const len = Math.hypot(40, 50), near = (a, b) => assert.ok(Math.abs(a - b) < .01, `${a} is not ${b}`);
  near(bendLen(it), len); assert.ok(bendLen({ ...it, front: 'curved' }) > len);
  assert.equal(problems(p).overlap.size, 0);
  const box = Object.assign(newItem(p, 'box'), { x: 1481, y: 165, len: 12, dep: 12 }); p.items.push(box); // on the floor in front of it
  assert.equal(problems(p).overlap.size, 0); p.items.pop();
  const back = readPlan(JSON.stringify(p), store()).items.at(-1);
  assert.deepEqual([back.at, back.front, back.a, back.b, back.secW, back.dep], ['tr', 'straight', 60, 60, 100, 110]);
  const was = JSON.stringify(bendFront(it)); it.a = 50; const l2 = bendLen(it);
  for (let i = 0; i < 4; i++) { turnPlan(p); near(bendLen(it), l2); }
  it.a = 60; assert.equal(JSON.stringify(bendFront(it)), was);
  assert.match(planSvg(p, 800, 600, 'x', {}), /class="hit" data-side="A"/); planSvg(p, 200, 100, 'x', { sm: true });
  assert.match(planText('x', p, 'ft'), /around the top right corner/);
  it.one = false; // an aisle of its own
  applyPlan(st, p);
  near(st.aisles[2].sides.A[0].w, len); assert.equal(st.aisles[2].sides.A.length, 1); assert.equal(st.aisles[2].sides.B.length, 0);
  st.aisles[2].sides.A[0].shelves[0].blocks.push({ id: 'z', f: 1 });
  applyPlan(st, JSON.parse(JSON.stringify(st.plan))); assert.equal(st.aisles[2].sides.A[0].shelves[0].blocks[0].id, 'z'); // products stay
  const moved = { ...it, x: it.x - 30, front: 'curved' }; // a copy of one that is on the plan already, moved a bit
  assert.ok(joinBend(p, moved, null, true)); assert.equal(moved.x, it.x);
  side.x = 100; assert.ok(!joinBend(p, newItem(p, 'bend')));
});

test('wall shelves joined by a corner are one aisle, keep their products, and come apart again', () => {
  const s = (w, ...ids) => ids.map(id => sec(w, 5, 34, [id]));
  for (const id of ['s3']) {
    const st = { ...store(), id, aisles: [['x'], ['v1', 'v2'], ['h1', 'h2', 'h3'], ['z']].map((ids, i) => ({ num: i + 1, name: 'n' + i, sides: { A: s(120, ...ids), B: [] } })) };
    const p = { w: 3000, d: 3000, items: [], notes: [] }, wall = o => { const it = Object.assign(newItem(p, 'aisle'), { sides: 1, capA: false, capB: false, dep: 60, secW: 120, shelves: 5, shelfH: 34 }, o); p.items.push(it); return it; };
    wall({ name: 'n0', n: 1, x: 0, y: 2000, from: 1 }); const V = wall({ name: 'n1', v: true, n: 2, x: 540, y: 200, from: 2 }), H = wall({ name: 'n2', v: false, n: 3, x: 100, y: 70, flipE: true, from: 3 }); wall({ name: 'n3', n: 1, x: 0, y: 1500, from: 4 });
    applyPlan(st, p); // four aisles of their own
    const d = JSON.parse(JSON.stringify(st.plan)), c = newItem(d, 'bend'), it = n => d.items.find(o => o.name === n);
    assert.ok(joinBend(d, c)); d.items.push(c);
    assert.deepEqual(aislesOf(d).map(o => o.name), ['n0', 'n2', 'n3']); // the longest shelf names it
    assert.deepEqual([it('n1'), it('n2'), c, it('n3')].map(o => aisleNo(d, o)), [2, 2, 2, 3]);
    // left to right as a shopper sees them: the top wall, the corner, down the right wall
    assert.deepEqual([[it('n2'), 0], [it('n2'), 2], [c, 0], [it('n1'), 0], [it('n1'), 1]].map(([o, i]) => sectionNo(d, o, i)), [1, 3, 4, 5, 6]);
    const tops = a => a.sides.A.map(x => (x.shelves[0].blocks[0] || {}).id || '-').join(' ');
    st.aisles[2].sides.A[1].shelves[0].h = 50;
    assert.equal(changes(st, d, width).removed, 0);
    applyPlan(st, d);
    assert.deepEqual(st.aisles.map(tops), ['x', 'h1 h2 h3 - v1 v2', 'z']); assert.deepEqual(st.aisles.map(a => [a.num, a.name]), [[1, 'n0'], [2, 'n2'], [3, 'n3']]);
    assert.equal(st.aisles[1].sides.A[1].shelves[0].h, 50); // its own height stays
    const same = JSON.stringify(st.aisles); applyPlan(st, JSON.parse(JSON.stringify(st.plan))); assert.equal(JSON.stringify(st.aisles), same);
    st.aisles[1].sides.A[3].shelves[0].blocks.push({ id: 'c1', f: 1 });
    const e = readPlan(JSON.stringify(st.plan), st); assert.deepEqual(e.items.map(o => [o.from, o.off, o.had]), st.plan.items.map(o => [o.from, o.off, o.had]));
    e.items.find(o => o.name === 'n2').n = 4; e.items.find(o => o.name === 'n2').x -= 120; applyPlan(st, e); // a longer wall
    assert.equal(tops(st.aisles[1]), 'h1 h2 h3 - c1 v1 v2');
    for (let i = 0; i < 4; i++) { const t = JSON.parse(JSON.stringify(st.plan)); for (let j = 0; j <= i; j++) turnPlan(t); assert.equal(aislesOf(t).length, 3); applyPlan(st, t); assert.equal(tops(st.aisles[1]), 'h1 h2 h3 - c1 v1 v2'); }
    const f = JSON.parse(JSON.stringify(st.plan)); renumber(f, f.items.find(o => o.name === 'n1'), 1); // a number typed on any part moves the whole aisle
    applyPlan(st, f); assert.deepEqual(st.aisles.map(tops), ['h1 h2 h3 - c1 v1 v2', 'x', 'z']);
    const g = JSON.parse(JSON.stringify(st.plan)); g.items.find(o => o.at).one = false; // every shelf on its own again
    applyPlan(st, g); assert.deepEqual(st.aisles.map(tops).sort(), ['c1', 'h1 h2 h3 -', 'v1 v2', 'x', 'z']);
    assert.ok(st.plan.items.every(o => o.off == null));
  }
  // a final layout from before corners could join keeps its numbers until it is opened and made final again
  const p = { w: 1000, d: 1000, items: [], notes: [] }; for (const o of [{ v: false, x: 0, y: 0 }, { v: true, x: 180, y: 120 }]) p.items.push(Object.assign(newItem(p, 'aisle'), { sides: 1, capA: false, capB: false, dep: 60, secW: 120, n: 1 }, o));
  const c = newItem(p, 'bend'); joinBend(p, c); p.items.push(c); assert.equal(aislesOf(p).length, 1); delete c.one; assert.equal(aislesOf(p).length, 3);
});

test('a name on a section or door stays when the layout is made final again', () => {
  const st = store(); applyPlan(st, defaultPlan(st));
  st.aisles[0].sides.A[1].name = 'Milk'; st.cooler.doors[0].name = 'Juice';
  const p = JSON.parse(JSON.stringify(st.plan)); p.items.find(o => o.kind === 'aisle' && o.from === 1).n += 1;
  applyPlan(st, p);
  assert.deepEqual(st.aisles[0].sides.A.map(s => s.name || '-').slice(0, 3), ['-', 'Milk', '-']); assert.equal(st.cooler.doors[0].name, 'Juice');
});

test('the names of the entrance and the exit are always on the plan, however small it is drawn', () => {
  const plan = { w: 2800, d: 2500, items: [{ id: 'a', kind: 'entrance', x: 1600, y: 2470, len: 183, dep: 30, v: false, name: 'Exit' }, { id: 'b', kind: 'entrance', x: 1790, y: 2470, len: 244, dep: 30, v: false }] };
  [[1200, 725, false], [900, 300, true]].forEach(([w, h, edit]) => {
    const at = t => +planSvg(plan, w, h, 'Test', { edit }).match(new RegExp(`translate\\(([\\d.]+),[^>]*>${t}<`))[1];
    assert.ok(at('ENTRANCE') - at('EXIT') > 45); // side by side, not over each other
  });
});

test('frozen glass doors get F numbers after the frozen island, and the cooler numbers stay', () => {
  const plan = { items: [{ id: 'a', kind: 'cooler', n: 3, name: 'Frozen Foods' }, { id: 'b', kind: 'cooler', n: 5, goods: 'frozen' }, { id: 'c', kind: 'cooler', n: 2, name: 'Freezer', goods: 'cooler' },
    { id: 'd', kind: 'multideck', n: 9, name: 'Dairy & drinks' }, { id: 'e', kind: 'aisle', look: 'freezer', n: 3, sides: 2, capD: true, capA: true, capB: true }] };
  assert.deepEqual(plan.items.slice(0, 4).map(it => [isFrozen(it), codeNo(plan, it)]), [[true, 9], [true, 12], [false, 9], [false, 11]]);
  assert.equal(iceCode(plan, plan.items[4], 'B', 3), 'F-06');
});
