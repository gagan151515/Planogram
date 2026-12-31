import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runsOf, placeRow, rowUsed, coverOf, overRows, trimRows, flowFill, cutRows, idsOn, holdRow, kindRows } from '../js/flow.js';

const W = { a: 10, b: 20 }, width = id => W[id];
const sec = (blocks, h = 34) => ({ w: 100, shelves: [{ h, blocks: blocks.map(([id, f]) => ({ id, f })) }] });
const xs = (secs, k) => Object.values(placeRow(secs, runsOf(secs)[0], 0, width, k)).map(p => p.x);

test('sections with the same shelves are one run; other heights start a new one', () => {
  assert.deepEqual(runsOf([sec([]), sec([]), sec([], 40), sec([], 40)]), [[0, 1], [2, 3]]);
  assert.deepEqual(runsOf([]), []);
});

test('products cross into the next section and push what is there', () => {
  assert.deepEqual(xs([sec([['a', 15]]), sec([['b', 2]]), sec([])]).slice(0, 2), [0, 150]);
});

test('a sliver at the end of a section closes up; real empty space stays', () => {
  assert.equal(xs([sec([['a', 9]]), sec([['b', 1]])])[1], 90);
  assert.equal(xs([sec([['a', 5]]), sec([['b', 1]])])[1], 100);
  assert.equal(xs([sec([]), sec([['b', 1]])])[1], 100); // a product put in section 2 of an empty aisle stays there
});

test('a product dropped first in a section stays at its left edge, unless the space is needed', () => {
  const drop = s => { s.shelves[0].blocks[0].at = 1; return s; };
  assert.equal(xs([sec([['a', 9]]), drop(sec([['b', 1]]))])[1], 100);
  assert.equal(xs([sec([['a', 12]]), drop(sec([['b', 1]]))])[1], 120);
  assert.deepEqual(xs([sec([['a', 9]]), drop(sec([['b', 1]])), sec([['a', 10]])]), [0, 100, 200]);
  assert.equal(xs([sec([['a', 9]]), drop(sec([['a', 11]]))])[1], 90);
});

test('when a section changes, the sections next to it stay where they are until its facings reach them', () => {
  const s = [sec([['a', 9]]), sec([['b', 1], ['a', 2]]), sec([['a', 3]])], first = q => s[q].shelves[0].blocks, change = f => { const keep = holdRow(s, [0, 1, 2], 0, width); f(); keep(); return xs(s); };
  assert.deepEqual(xs(s), [0, 90, 200]);
  assert.deepEqual(change(() => { first(0)[0].f = 4; }), [0, 90, 200]);
  assert.deepEqual(change(() => { first(0)[0].f = 12; }), [0, 120, 200]);
  assert.deepEqual(change(() => { first(0)[0].f = 11; }), [0, 120, 200]);
  const inner = q => placeRow(s, [0, 1, 2], 0, width)[q].xs;
  assert.deepEqual(inner(1), [120, 140]);
  change(() => { first(1).shift(); }); assert.deepEqual(inner(1), [110]); // the first one is moved away: the next one closes up to the section before it
  change(() => { first(1).push({ id: 'b', f: 1 }, { id: 'a', f: 1 }); }); assert.deepEqual(inner(1), [110, 130, 150]);
  change(() => { first(1).splice(1, 1); }); assert.deepEqual(inner(1), [110, 130]); // one from the middle: the gap closes
  assert.deepEqual(change(() => { first(0).length = 0; }).slice(1), [110, 200]);
  change(() => { first(1).pop(); }); assert.deepEqual(inner(1), [100]); // nothing before it any more: the section's own left edge
  assert.deepEqual(coverOf(s, width), [0, 20, 30]);
});

test('a section that starts before its line goes back to the line when its first product leaves, not further left', () => {
  const s = [sec([['a', 9]]), sec([['a', 1], ['b', 1], ['a', 2]])], l = s[1].shelves[0].blocks, xs1 = () => placeRow(s, [0, 1], 0, width)[1].xs;
  const change = f => { const keep = holdRow(s, [0, 1], 0, width); f(); keep(); return xs1(); };
  assert.deepEqual(xs1(), [90, 100, 120]);
  assert.deepEqual(change(() => { l.splice(1, 1); }), [90, 100]);
  assert.deepEqual(change(() => { l.shift(); }), [100]);
});

test('products move toward the start when the end of the aisle is reached, so everything that fits is shown', () => {
  const s = [sec([]), sec([['a', 15]])];
  assert.equal(xs(s)[1], 50);
  assert.equal(overRows(s, width), 0);
  assert.deepEqual(coverOf(s, width), [50, 100]);
  assert.deepEqual(flowFill(s, width), { used: 150, cap: 200 });
});

test('products that had to move toward the start stay against the ones before them', () => {
  assert.deepEqual(xs([sec([['a', 4]]), sec([]), sec([['a', 15]])]), [0, 100, 40]); // section 3 holds 150 of its 100 cm
});

test('trimming takes facings off the biggest products until the shelf fits, and keeps every product', () => {
  const s = [sec([['a', 20], ['b', 1]]), sec([['b', 6]])];
  assert.equal(overRows(s, width), 1);
  const off = trimRows(s, width);
  assert.ok(off > 0 && rowUsed(s, [0, 1], 0, width) <= 200);
  assert.deepEqual(s.map(x => x.shelves[0].blocks.length), [2, 1]);
  assert.equal(trimRows(s, width), 0);
  const only = [sec([['b', 15]]), sec([['a', 1]])], keep = only[0].shelves[0].blocks[0];
  trimRows(only, width, b => b !== keep);
  assert.equal(keep.f, 15);
});

test('what runs past the end comes off, in shelf order, and is not counted as placed', () => {
  const s = [sec([['a', 12]]), sec([['b', 5], ['a', 1]])];
  assert.deepEqual(idsOn(s, width), ['a', 'b']);
  assert.equal(s[1].shelves[0].blocks.length, 2); // only looked
  assert.deepEqual(cutRows(s, width), { gone: ['a'], facings: 2 });
  assert.deepEqual(s.map(x => x.shelves[0].blocks.map(b => b.f)), [[12], [4]]);
  assert.equal(rowUsed(s, [0, 1], 0, width), 200);
  assert.deepEqual(cutRows(s, width), { gone: [], facings: 0 });
});

test('dry shelves over a freezer have their own length: products and percentages go by that', () => {
  const two = () => ({ w: 100, shelves: [{ h: 34, w: 50, blocks: [] }, { h: 34, blocks: [] }] }), s = [two(), two()];
  s[1].shelves[0].blocks = [{ id: 'a', f: 5 }]; s[1].shelves[1].blocks = [{ id: 'a', f: 5 }];
  assert.equal(placeRow(s, [0, 1], 0, width)[1].x, 50);
  assert.equal(placeRow(s, [0, 1], 1, width)[1].x, 100);
  assert.deepEqual(coverOf(s, width), [0, 67]); // 50 of 50 and 50 of 100 cm
});

test('products of one category next to each other are one bar, cut off at the end of the shelf', () => {
  const kind = id => ({ a: 'Milk', b: 'Cheese' })[id], rows = (secs, run) => kindRows(secs, run, 0, width, kind).map(r => [r.key, r.si, r.x, r.w]);
  assert.deepEqual(rows([sec([['a', 9]]), sec([['a', 2], ['b', 1]])], [0, 1]), [['Milk', 0, 0, 110], ['Cheese', 1, 10, 20]]);
  assert.deepEqual(rows([sec([['a', 3]]), sec([['a', 1]])], [0, 1]), [['Milk', 0, 0, 30], ['Milk', 1, 0, 10]]); // empty space between them
  const held = sec([['a', 1]]); held.shelves[0].blocks[0].at = 0;
  assert.deepEqual(rows([sec([['a', 9]]), held], [0, 1]), [['Milk', 0, 0, 110]]); // a sliver doesn't cut the line
  assert.deepEqual(rows([sec([['b', 1], ['a', 9]])], [0]), [['Cheese', 0, 0, 20], ['Milk', 0, 20, 80]]);
});
