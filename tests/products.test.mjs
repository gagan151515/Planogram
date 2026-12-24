// Run with: node --test tests/*.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { setLibrary, useSizes, syncItem, asSent, saveSize, keepTypedSizes, applyToProducts } from '../js/products.js';

const juice = { id: 'c1', plu: '6280000001', name: 'Juice', brand: 'Bog', w: 9.5, h: 30, est: true, photo: 'img/lib/c1.webp' };
const jam = { id: 'c2', plu: '6280000002', name: 'Jam', brand: 'Dalfour', w: 7, h: 11, photo: 'img/lib/c2.webp' };
let sizes;
beforeEach(() => { setLibrary([{ ...juice }, { ...jam }]); sizes = {}; useSizes(sizes); });

test('a saved endcap item takes the current library size and photo', () => {
  const it = { key: 'a', plu: '6280000002', name: 'Form name', w: 6, h: 9, est: 3, lib: 'img/lib/old.webp' };
  assert.equal(syncItem(it), true);
  assert.deepEqual([it.w, it.h, it.est, it.lib], [7, 11, undefined, 'img/lib/c2.webp']);
  assert.equal(it.name, 'Form name');
  assert.equal(syncItem(it), false);
});

test('an item that is still a library guess stays marked as a guess', () => {
  const it = { key: 'a', plu: '6280000001', w: 5, h: 5, est: 3, lib: '' };
  syncItem(it);
  assert.deepEqual([it.w, it.h, it.est], [9.5, 30, 3]);
});

test('a size typed on one endcap item reaches other items and the planograms', () => {
  const a = { key: 'a', plu: '6280000001', w: 9.5, h: 30, est: 3 }, b = { key: 'b', plu: '6280000001', w: 9.5, h: 30, est: 3 };
  const P = { c1: { id: 'c1', name: 'x', brand: '', w: 1, h: 1 } };
  saveSize(a, 8, 27);
  syncItem(a); syncItem(b); applyToProducts(P);
  assert.deepEqual([a.w, a.h, a.est, b.w, b.h, b.est, P.c1.w, P.c1.h], [8, 27, undefined, 8, 27, undefined, 8, 27]);
});

test('a size typed for a product outside the library is shared by its PLU', () => {
  const a = { key: 'a', plu: '999', w: 5, h: 5, est: 1 }, b = { key: 'b', plu: '999', w: 5, h: 5, est: 1 };
  saveSize(a, 8, 27); syncItem(b);
  assert.deepEqual([b.w, b.h, b.est], [8, 27, undefined]);
});

test('an item with no PLU keeps its own typed size', () => {
  const a = { key: 'a', plu: '', w: 5, h: 5, est: 1 };
  saveSize(a, 8, 27); syncItem(a);
  assert.deepEqual([a.w, a.h, a.est, Object.keys(sizes)], [8, 27, undefined, []]);
});

test('a real size added to the library later replaces an older typed one', () => {
  const it = { key: 'a', plu: '6280000001', w: 9.5, h: 30, est: 3 };
  saveSize(it, 8, 27);
  setLibrary([{ ...juice, w: 8.2, h: 27.5, est: undefined }]);
  syncItem(it);
  assert.deepEqual([it.w, it.h], [8.2, 27.5]);
});

test('a real size is never replaced by a library guess', () => {
  const it = { key: 'a', plu: '6280000001', w: 8, h: 27 };
  syncItem(it);
  assert.deepEqual([it.w, it.h, it.est], [8, 27, undefined]);
});

test('sizes typed before syncing existed are kept and shared', () => {
  const typed = { key: 'a', plu: '6280000002', w: 6, h: 12 }, copied = { key: 'b', plu: '6280000001', w: 5, h: 5, est: 3 };
  const sign = { key: 'sign1', kind: 'sign', w: 18, h: 22 };
  keepTypedSizes([typed, copied, sign]);
  [typed, copied, sign].forEach(syncItem);
  assert.deepEqual([typed.w, typed.h, copied.w, sign.w], [6, 12, 9.5, 18]);
  assert.deepEqual(Object.keys(sizes), ['c2']);
});

test('an old size that only differs by being turned is not mistaken for a typed one', () => {
  const it = { key: 'a', plu: '6280000002', w: 11.2, h: 6.8 };
  keepTypedSizes([it]); syncItem(it);
  assert.deepEqual([it.w, it.h, Object.keys(sizes)], [7, 11, []]);
});

test('a corrected product keeps its old size and photo on endcaps that already had it; new items get the new ones', () => {
  setLibrary([{ id: 'x1', plu: '111', w: 8.7, h: 28, est: true, photo: 'new.webp', was: { w: 12, h: 28, photo: 'old.webp' } }]);
  useSizes({});
  const old = { plu: '111', w: 12, h: 28, est: 3, lib: 'old.webp' }, fresh = { plu: '111', w: 10, h: 20, est: 1, lib: '' };
  assert.equal(syncItem(old), false);
  syncItem(fresh);
  assert.deepEqual([fresh.w, fresh.h, fresh.lib], [8.7, 28, 'new.webp']);
  const sent = () => ({ items: [{ id: 'x1', f: 2 }] });
  assert.deepEqual(asSent(sent(), '2026-12-20T00:00:00Z').items[0], { id: null, f: 2, plu: '111', w: 12, h: 28, lib: 'old.webp' });
  assert.equal(asSent(sent(), '2027-01-05T00:00:00Z').items[0].id, 'x1');
});
