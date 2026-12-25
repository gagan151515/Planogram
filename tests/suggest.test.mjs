import test from 'node:test';
import assert from 'node:assert/strict';
import { advisor, YES, MAYBE, NO } from '../js/suggest.js';

const row = (name, units, { cat = 'Dairy', sub = 'Milk', price = 5, recent = 9 } = {}) => ['1', name, cat, sub, units, units.map(u => u * price), recent];
const shelf = [40, 60, 80, 100, 120].map((u, i) => row('Milk ' + i, [u, u, u]));
const say = (r, store = 2, rest = shelf) => advisor([...rest, r], 8)(r, store);

test('a strong seller in the other stores is worth listing', () => assert.equal(say(row('Best', [200, 200, 0])).say, YES));
test('the same seller proven in one store only is a maybe', () => assert.equal(say(row('Best', [200, 0, 0])).say, MAYBE));
test('a slow seller is not', () => assert.equal(say(row('Slow', [4, 3, 0])).say, NO));
test('an average seller is a maybe', () => assert.equal(say(row('Ok', [65, 65, 0])).say, MAYBE));
test('seasonal items and items that stopped selling are not', () => {
  assert.equal(say(row('Eggnog (1 L)', [200, 200, 0])).say, NO);
  assert.equal(say(row('Gone', [200, 200, 0], { recent: 0 })).say, NO);
});
test('a store that sells nothing like it is told so', () => assert.match(say(row('Brie', [200, 200, 0], { sub: 'Cheese' })).why, /sells no Cheese/));
