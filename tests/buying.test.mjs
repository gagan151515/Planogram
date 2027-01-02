import test from 'node:test';
import assert from 'node:assert/strict';
import { moneyOf, figuresOf, change, orderOf, seasonOf, scaleTop, heatOf } from '../js/buying.js';

const months = ['2025-12', ...Array.from({ length: 11 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`)], same = v => Array(12).fill(v), sum = l => l.reduce((a, b) => a + b, 0);
const row = (u, year, two, cat = 'Snacks') => ['1', 'Chips', cat, '', u, year, two];
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

test('sales $ a month add up to the totals of the feed', () => {
  const m = moneyOf(row([same(10)], [160], [60]), 0);
  near(sum(m), 160); near(m[10] + m[11], 60); near(m[0], 10);
  near(sum(moneyOf(row([[...same(10).slice(2), 0, 0]], [100], [0]), 0)), 100); // stopped
  assert.deepEqual(moneyOf(row([same(0)], [0], [0]), 0), same(0));
});
test('the chosen months against the ones before, over the chosen stores', () => {
  const u = [...Array(6).fill(1), 2, 2, 2, 4, 4, 4], d = { months, rows: [row([u, same(1)], [30, 12], [8, 2]), row([same(9), same(9)], [9, 9], [1, 1], 'Bottle Return')] };
  const [x, ...more] = figuresOf(d, [0], 3);
  assert.equal(more.length, 0); // no deposits
  assert.deepEqual([x.c, x.p], [12, 6]);
  assert.equal(figuresOf(d, [0, 1], 3)[0].c, 15);
  assert.equal(change(12, 6), 1); assert.equal(change(5, 0), null);
});
test('an order covers the weeks asked for, and nothing for an item that stopped', () => {
  assert.equal(orderOf(row([same(61)], [0], [0]), 0, months, 1), 14); // 122 in 61 days
  assert.equal(orderOf(row([same(61)], [0], [0]), 0, months, 2), 28);
  assert.equal(orderOf(row([same(61).with(11, 0)], [0], [0]), 0, months, 2), 0);
});
test('a season is a real peak, not a new or a dropped item', () => {
  const at = (...l) => same(0).map((_, i) => (l.includes(i) ? 50 : 0));
  assert.equal(seasonOf(at(6, 7, 8), months).from, 6); // June to August
  assert.equal(seasonOf(at(10, 11, 0), months).from, 10); // October to December, over the end of the year
  assert.equal(seasonOf(at(9, 10, 11), months), null); // new
  assert.equal(seasonOf(at(0, 1, 2), months), null); // dropped
  assert.equal(seasonOf(same(50), months), null);
  assert.ok(seasonOf([5, 5, 5, 5, 5, 5, 5, 5, 5, 60, 60, 60], months));
});
test('the scale ends just above the highest month, in four round steps', () => {
  assert.equal(scaleTop(190890), 200000);
  assert.equal(scaleTop(1230000), 1600000);
  for (let v = 1; v < 1e8; v *= 1.37) { const t = scaleTop(v); assert.ok(t >= v && t <= v * 1.7, `${v}: ${t}`); }
  assert.ok(scaleTop(0) > 0);
});
test('each store is measured against its own months', () => {
  assert.deepEqual(heatOf([10, 20, 30]), [0, 2, 4]);
  assert.deepEqual(heatOf([1000, 2000, 3000]), [0, 2, 4]);
  assert.deepEqual(heatOf([5, 5, 5]), [0, 0, 0]);
});
