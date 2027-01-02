// The sums behind the price summary, with made-up prices
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.document ??= {}; globalThis.matchMedia ??= () => ({ matches: false });
const { points, average, current, start, moves, versus, ticks, bends } = await import('../js/pricetrend.js');
const it = { plu: '1', name: 'A', ours: 2, size: 1, unit: 'lb', stores: { ss: { price: 1, size: 1, unit: 'lb' }, tt: { price: 2, size: 1, unit: 'lb' } } };
const p = (d, price, more) => ({ d, price, size: 1, unit: 'lb', ...more });

test('past prices are in our own unit, and a sale without a known regular price is left out of "without discounts"', () => {
  const l = [{ d: 'a', price: 1, size: 453.592, unit: 'g' }, p('b', 1, { sale: true, listed: '$1.54 avg/ea ($1.00/lb), was $2.31' }), p('c', 1, { sale: true, listed: '$1.00/lb (sale)' }), p('d', 1, { unit: 'each' })];
  assert.deepEqual(points(it, l).map(x => +x.v.toFixed(2)), [1, 1, 1]);
  assert.deepEqual(points(it, l, true).map(x => +x.v.toFixed(2)), [1, 1.5]);
});
test('a move needs the same product and another price', () => {
  const run = h => moves([it], { 1: h }).map(x => [x.k, x.g]);
  assert.deepEqual(run({ ss: [p('a', 1), p('b', 2)], tt: [p('a', 1), p('b', 3, { changed: true })], wm: [p('a', 1), p('b', 1)], ps: [p('b', 1)] }), [['ss', 1]]);
  assert.deepEqual(run({ ss: [p('a', 1, { store: 'Langley' }), p('b', 2)], tt: [p('a', 1, { url: 'x' }), p('b', 2, { url: 'y' })] }), []);
});
test('against one store: counts and the middle gap', () => {
  assert.deepEqual(versus([it], 'ss'), { n: 1, win: 0, tie: 0, lose: 1, mid: 1 });
  assert.equal(versus([it], 'tt').tie, 1); assert.equal(versus([it], 'so').mid, null);
});
test('the price axis holds every price, in round steps', () => {
  for (const [a, b] of [[1.99, 1.99], [.33, .4], [2, 4.99], [12, 38]]) { const t = ticks(a, b); assert.ok(t[0] <= a && t.at(-1) >= b && t.length >= 3 && t.length <= 8, `${a} ${b} ${t}`); }
});
test('weekly and monthly points are averages, weeks start on Monday', () => {
  assert.deepEqual([start('2027-01-03', 'week'), start('2027-01-04', 'week'), start('2027-01-31', 'month'), start('2027-01-03', '')], ['2026-12-28', '2027-01-04', '2027-01-01', '2027-01-03']);
  const l = points(it, [p('2027-01-04', 2), p('2027-01-08', 3, { sale: true }), p('2027-01-11', 4)]);
  assert.deepEqual(average(l, 'week').map(x => [x.d, x.v, x.p.sale]), [['2027-01-04', 2.5, true], ['2027-01-11', 4, false]]);
  assert.deepEqual(average(l, 'month').map(x => [x.d, x.v]), [['2027-01-01', 3]]);
});
test('prices from the store locations of before are not in the trends', () => {
  assert.deepEqual(current({ ss: [p('a', 1, { store: 'Langley' }), p('b', 2)], ours: [{ d: 'a', price: 1 }] }), { ss: [p('b', 2)], ours: [{ d: 'a', price: 1 }] });
});
test('every question mark on the page has a text', async () => {
  const { HELP } = await import('../js/pricehelp.js'), { readFileSync } = await import('node:fs');
  const ids = ['prices', 'pricetrend'].flatMap(f => [...readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8').matchAll(/\bq\('(\w+)'\)/g)].map(m => m[1])).concat('ours', 'store', 'gap', 'flag');
  ids.forEach(i => assert.equal(HELP[i]?.length, 2, i));
});
test('a bent line starts and ends on the prices and never goes past them', () => {
  const q = [[0, 5], [10, 9], [20, 9], [30, 2]], b = bends(q);
  assert.equal(b.length, 3);
  b.forEach((d, i) => { const n = d.match(/-?[\d.]+/g).map(Number), ys = [q[i][1], q[i + 1][1]]; assert.deepEqual([n[0], n[1], n[6], n[7]], [...q[i], ...q[i + 1]]); for (const y of [n[3], n[5]]) assert.ok(y >= Math.min(...ys) && y <= Math.max(...ys), d); });
});
