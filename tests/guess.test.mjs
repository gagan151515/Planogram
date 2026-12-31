import test from 'node:test';
import assert from 'node:assert/strict';
import { guesses, storeGuesses, confirm, kept, markOf } from '../js/guess.js';
import { newItem, readPlan } from '../js/plan.js';

const plan = { w: 1000, d: 1000, items: [] }, add = (k, o = {}) => ({ ...newItem(plan, k), ...o });
test('a new fixture is a guess until its sizes are confirmed, and again after a change', () => {
  const it = add('multideck', { n: 9, secW: 120 });
  assert.ok(guesses({ id: 's1' }, it).includes('n'));
  confirm(it, 'n');
  assert.equal(kept({ id: 's1' }, it), 'n');
  confirm(it, 'secW', 'dep', 'shelves', 'shelfH');
  assert.equal(markOf({ id: 's1' }, it), 'ok');
  assert.deepEqual(guesses({ id: 's1' }, it), []); // number and width give the length
  it.n = 8;
  assert.ok(guesses({ id: 's1' }, it).includes('n'));
});
test('what was measured in a store is not a guess', () => {
  const a = add('aisle', { secW: 121.92 });
  assert.ok(!guesses({ id: 's4' }, a).includes('secW'));
  assert.ok(guesses({ id: 's1' }, a).includes('secW'));
  assert.deepEqual(guesses({ id: 's4' }, add('coldcap')), ['dep']); // 4 ft wide is confirmed, the rest is not known yet
  a.secW = 100;
  assert.ok(guesses({ id: 's4' }, a).includes('secW'));
});
test('confirmed sizes stay in a layout file, only as numbers', () => {
  const st = { id: 's1', aisles: [], cooler: { doors: [] }, multideck: { sides: { A: [] } } }, it = add('box');
  confirm(it, 'len'); it.sure.evil = '<b>'; it.sure.dep = 'x';
  const p = readPlan(JSON.stringify({ ...plan, items: [it], sure: { W: 1000 } }), st);
  assert.deepEqual(Object.keys(p.items[0].sure), ['len']);
  assert.deepEqual(storeGuesses(p), ['D']);
});
