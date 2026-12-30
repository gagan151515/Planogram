import test from 'node:test';
import assert from 'node:assert/strict';
import { itemsOf } from '../js/sales.js';
import { adviceOf } from '../js/advise.js';

const months = ['2025-12', ...Array.from({ length: 11 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`)], names = ['North', 'South'], none = Array(12).fill(0), same = v => Array(12).fill(v);
const row = (plu, name, a, b, price = 5) => { const t = l => l.reduce((x, y) => x + y, 0); return [plu, name, 'Dairy', 'Milk', [a, b], [t(a) * price, t(b) * price], [t(a.slice(-2)) * price, t(b.slice(-2)) * price]]; };
const gone = [90, 90, 90, 90, 90, 90, 90, 90, 90, 0, 0, 0];
const rows = [row('1', 'Steady', same(400), same(400)), row('2', 'Stopped north', gone, same(300)), row('3', 'Stopped', gone, none), row('4', 'Dead', [5, 5, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0], none),
  row('5', 'Slow', same(1), none), row('6', 'Rising', [...same(40).slice(2), 120, 120], none), row('7', 'Falling', [...same(80).slice(2), 20, 20], none), row('8', 'Eggnog', [90, 0, 0, 0, 0, 0, 0, 0, 0, 0, 30, 60], none)];
const say = (plu, store) => { const r = adviceOf({ months, rows }, store, names).rows.find(x => x.plu === plu && x.g !== 'best'); return r && r.do; };

test('the products list is the last 2 months, and a week is their average', () => {
  const l = itemsOf({ months, rows });
  assert.equal(l.when, 'October and November');
  assert.equal(l.weeks, 61 / 7);
  assert.deepEqual(l.items.find(r => r[0] === '2'), ['2', 'Stopped north', 'Dairy', 'Milk', [0, 600], [0, 3000], 300]);
  assert.ok(!l.items.some(r => r[0] === '3')); // sold nowhere lately: not in the list
});
test('advice for one store, and for all stores added up', () => {
  assert.equal(say('2', 0), 'Sells in other stores');
  assert.equal(say('2', null), undefined); // together it still sells
  assert.equal(say('3', 0), 'Find out why');
  assert.equal(say('4', null), 'Take out');
  assert.equal(say('5', 0), 'Take out');
  assert.equal(say('6', 0), 'More space');
  assert.equal(say('7', 0), 'Less space');
  assert.equal(say('8', 0), 'Only for the season');
  assert.equal(say('1', 0), undefined);
  assert.equal(say('1', 1), undefined);
});
test('best sellers make half of the sales', () => assert.deepEqual(adviceOf({ months, rows }, null, names).rows.filter(r => r.g === 'best').map(r => r.plu), ['1']));
