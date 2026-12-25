import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { setFacts, setLibrary, factsOf, useSizes, saveSize, applyToProducts, syncItem } from '../js/products.js';
import { sizeOf, unitsDeep, toProducts } from '../js/goods.js';
import { P, addGoods } from '../js/data.js';

const row = (plu, name) => [plu, name, 'Chilled Dairy', 'Milk & Cream', [1, 0, 0, 0, 0, 0]];
const facts = { sources: [['A maker', 'https://example.com/']], items: { 91: [9.8, 25.4, 9.7, 'c', 1, 0], 92: [7, 14.6, 7, 'r', 2], 93: [5, 5, 5, 'e', 0] } };

test('the size comes from data/goods.json, and only a listed size counts as real', () => {
  setFacts(facts);
  const z = sizeOf('91', 'Milk (2 L)', 'Chilled Dairy', 'Milk & Cream');
  assert.deepEqual([z.w, z.h, z.d, z.est, z.kind], [9.8, 25.4, 9.7, true, 'carton']);
  assert.equal(sizeOf('92', 'Milk (473 ml)', 'Chilled Dairy', 'Milk & Cream').est, false);
  const none = sizeOf('99', 'Milk (2 L)', 'Chilled Dairy', 'Milk & Cream');
  assert.ok(none.w > 0 && none.est && none.d === undefined);
  assert.deepEqual(factsOf('91').source, facts.sources[0]);
});
test('a lid or label photo is only for the list, not for the shelves', () => {
  setFacts(facts); setLibrary([]);
  globalThis.URL.createObjectURL = () => 'blob:drawn';
  addGoods([row('91', 'Milk (2 L)'), row('92', 'Milk (473 ml)'), row('93', 'Milk (100 ml)')]);
  assert.deepEqual(['u91', 'u92', 'u93'].map(id => P[id].src), ['img/goods/91.webp', 'blob:drawn', 'blob:drawn']);
  assert.equal(factsOf('92').photo, 'img/goods/92.webp');
  assert.equal(factsOf('93').photo, null);
});
test('one facing holds as many units as fit front to back', () => {
  assert.equal(unitsDeep({ d: 9.8 }, 60), 6);
  assert.equal(unitsDeep({ d: 10 }, 60), 6);
  assert.equal(unitsDeep({ d: 70 }, 60), 1);
  assert.equal(unitsDeep({}, 60), null);
});
test('a typed size keeps its depth and is used from then on', () => {
  setFacts(facts); useSizes({});
  const [p] = toProducts([row('91', 'Milk (2 L)')]);
  saveSize(p, 10, 25, 11);
  const again = { u91: toProducts([row('91', 'Milk (2 L)')])[0] };
  applyToProducts(again);
  assert.deepEqual([again.u91.w, again.u91.h, again.u91.d, again.u91.est], [10, 25, 11, false]);
  useSizes({});
});
test('data/goods.json is complete: sane sizes, a file for every photo, no loose files', () => {
  const root = new URL('../', import.meta.url), f = JSON.parse(readFileSync(new URL('data/goods.json', root)));
  const files = new Set(readdirSync(new URL('img/goods/', root))), used = new Set();
  Object.entries(f.items).forEach(([plu, [w, h, d, how, photo, src, by]]) => {
    assert.ok(w >= 1 && w <= 46 && h >= 1 && h <= 43 && d > 0 && d <= 61, `${plu}: ${w} x ${h} x ${d}`);
    assert.ok('rce'.includes(how) && [0, 1, 2].includes(photo), plu);
    if (how !== 'e') assert.ok(f.sources[src], `${plu} has no source`);
    if (photo) { used.add(`${plu}.webp`); assert.ok(f.photos[by], `${plu} has no photo source`); }
  });
  assert.deepEqual([...used].filter(x => !files.has(x)), []);
  assert.deepEqual([...files].filter(x => !used.has(x)), []);
});
test('an endcap item outside the library takes the front photo and size, and never a photo that is only for the list', () => {
  setFacts(facts); setLibrary([]); useSizes({});
  const a = { key: 'a', plu: '91', w: 5, h: 5, est: 1, lib: '' }, b = { key: 'b', plu: '92', w: 5, h: 5, est: 1, lib: 'img/goods/92.webp' }, typed = { key: 'c', plu: '91', w: 8, h: 20, lib: '' };
  [a, b, typed].forEach(syncItem);
  assert.deepEqual([a.lib, a.w, a.h, a.est], ['img/goods/91.webp', 9.8, 25.4, 3]);
  assert.equal(b.lib, '');
  assert.deepEqual([typed.lib, typed.w, typed.h], ['img/goods/91.webp', 8, 20]);
});
