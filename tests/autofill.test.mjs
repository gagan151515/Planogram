import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillRetail } from '../js/autofill.js';
import { P } from '../js/data.js';

const drinks = ['a', 'b', 'c', 'd'];
drinks.forEach((id, i) => { P[id] = { id, name: id, brand: id, cat: 'drinks', w: 7, h: 18 + i, d: 7 }; });
const sec = blocks => ({ w: 187.5, shelves: [32, 25.5, 28.5].map((h, i) => ({ h, blocks: i ? [] : blocks })) });

test('Auto-fill keeps what is on an endcap and fills the gaps around it', () => {
  const s = sec([{ id: drinks[0], f: 2 }]), r = fillRetail([s], drinks.slice(1));
  assert.ok(r.placed > 0);
  assert.deepEqual(s.shelves[0].blocks[0], { id: drinks[0], f: 2 });
  assert.ok(s.shelves.every(sh => sh.blocks.length));
});

test('Auto-fill never puts more on a narrow step than fits', () => {
  P.wide = { id: 'wide', name: 'wide', brand: 'w', cat: 'bread', w: 35, h: 10, d: 7 };
  P.huge = { id: 'huge', name: 'huge', brand: 'h', cat: 'bread', w: 90, h: 10, d: 7 };
  const step = { w: 56, shelves: [{ h: 30, blocks: [] }] }, r = fillRetail([step], ['wide', 'huge']);
  assert.deepEqual(step.shelves[0].blocks, [{ id: 'wide', f: 1 }]);
  assert.deepEqual(r.left, ['huge']);
});
