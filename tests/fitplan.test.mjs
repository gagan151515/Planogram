import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scalePlan, shrink, itemsOn } from '../js/fitplan.js';
import { P } from '../js/data.js';

const add = (id, sub, w = 10, h = 20) => { P[id] = { id, name: id, brand: id, cat: 'Chilled Dairy', sub, w, h }; return id; };
const secs = (n, w, m, h = 30) => Array.from({ length: n }, () => ({ w, shelves: Array.from({ length: m }, () => ({ h, blocks: [] })) }));
const sales = {}, sold = id => sales[id] || 0;
// 4 sections of 4 shelves of 100 cm: milk in the first 2, yogurt in the last 2, 5 products of 2 facings on a shelf
const big = secs(4, 100, 4);
big.forEach((s, si) => s.shelves.forEach((sh, i) => { for (let n = 0; n < 5; n++) { const id = add(`${si}${i}${n}`, si < 2 ? 'Milk' : 'Yogurt'); sales[id] = 1 + si * 20 + i * 5 + n; sh.blocks.push({ id, f: 2 }); } }));
const used = l => l.reduce((t, b) => t + P[b.id].w * b.f, 0);

test('half the shelves: shares stay, nothing past the end, every product once', () => {
  const to = secs(2, 100, 4), before = JSON.stringify([big, to]), r = scalePlan(big, to, { sold }), on = r.blocks.flat(2);
  assert.equal(JSON.stringify([big, to]), before);
  r.blocks.flat().forEach(l => assert.ok(used(l) <= 100.01));
  assert.equal(new Set(on.map(b => b.id)).size, on.length);
  assert.equal(on.length + r.off.length, 80);
  const milk = used(on.filter(b => P[b.id].sub === 'Milk')) / used(on);
  assert.ok(milk > .45 && milk < .55, `milk has ${milk}`);
  assert.ok(r.blocks[0].flat().filter(b => P[b.id].sub === 'Milk').length > r.blocks[0].flat().length * .8); // still on the left
  on.forEach(b => assert.ok(b.f <= 2));
});
test('the slowest sellers lose a facing first, then stay off. The best third keeps 2', () => {
  const l = ['000', '001', '002', '003', '004', '010'].map(id => ({ id, f: 2, w: 10 }));
  assert.deepEqual(shrink(l, 100, sold), { '000': 1, '001': 1, '002': 2, '003': 2, '004': 2, '010': 2 });
  assert.deepEqual(shrink(l, 60, sold), { '002': 1, '003': 1, '004': 2, '010': 2 });
  assert.deepEqual(shrink(l, 1, sold), { '010': 1 });
  assert.deepEqual(shrink([{ id: '000', f: 9, w: 10 }, { id: '001', f: 2, w: 10 }], 60, sold), { '000': 4, '001': 2 });
});
test('the same shelves get the same planogram, and a bigger cooler everything', () => {
  const same = scalePlan(big, secs(4, 100, 4), { sold });
  assert.deepEqual(same.blocks, big.map(s => s.shelves.map(sh => sh.blocks)));
  const more = scalePlan(big, secs(6, 100, 5), { sold });
  assert.equal(more.off.length, 0); assert.ok(more.blocks.flat(2).every(b => b.f === 2));
});
test('too tall, or already in the other store: stays off and says why', () => {
  const from = secs(1, 100, 2); from[0].shelves[0].blocks = [{ id: add('tall', 'Milk', 10, 60), f: 1 }, { id: '000', f: 1 }, { id: '001', f: 1 }]; from[0].shelves[1].blocks = [{ id: '000', f: 2 }];
  const o = { sold, why: id => (id === '001' ? 'else' : '') }, r = scalePlan(from, secs(1, 100, 2), o);
  assert.deepEqual(r.off, [{ id: 'tall', why: 'tall' }, { id: '001', why: 'else' }]);
  assert.equal(itemsOn(from).find(x => x.id === '000').f, 3); assert.equal(r.facings['000'], 3);
  assert.equal(scalePlan(from, secs(1, 100, 1), { ...o, lies: true }).off.length, 1); // lying down, height doesn't count
  assert.deepEqual(scalePlan(from, secs(1, 100, 2), { sold, why: () => 'not' }).blocks, [[[], []]]);
});
