import test from 'node:test';
import assert from 'node:assert/strict';
import { colOf, place } from '../js/board.js';

test('an idea follows its reminder date until it is moved by hand', () => {
  const col = (remind, more) => colOf({ remind, ...more }, '2026-12-20');
  assert.equal(col('2026-11-02'), 'now');
  assert.equal(col('2026-12-31'), 'now');
  assert.equal(col('2027-01-01'), 'next');
  assert.equal(col('2027-02-01'), 'later');
  assert.equal(col(''), 'later');
  assert.equal(col('2026-12-31', { col: 'later' }), 'later');
  assert.equal(col('2026-12-31', { col: 'later', done: true }), 'done');
});

test('a dropped card lands above the card it was dropped on, and can leave Done again', () => {
  const [a, b, c] = [{ id: 'a' }, { id: 'b' }, { id: 'c' }], list = [a, b, c], ids = () => list.map(x => x.id).join('');
  place(list, c, 'next', a, '2026-12-20');
  assert.equal(ids(), 'cab');
  assert.equal(c.col, 'next');
  place(list, c, 'done', undefined, '2026-12-20');
  assert.equal(ids(), 'abc');
  assert.deepEqual([c.done, c.doneOn], [true, '2026-12-20']);
  place(list, c, 'now', b, '2026-12-21');
  assert.equal(ids(), 'acb');
  assert.deepEqual([c.done, c.doneOn, c.col], [false, undefined, 'now']);
});
