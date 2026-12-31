// Adding an item and the column filters of the price list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newItem, readLink, fits } from '../js/priceitem.js';
import { calc, per } from '../js/pricecalc.js';
const code = readFileSync(new URL('../supabase/functions/price-check/index.ts', import.meta.url), 'utf8');
const { idOf, firstTasks, outcome } = await import('data:text/javascript,' + encodeURIComponent(code));

const LINKS = {
  ss: 'https://www.realcanadiansuperstore.ca/en/red-dragon-fruit/p/20000000001_EA?source=x', wm: 'https://www.walmart.ca/en/ip/Dragon-Fruit/6000000000001', tt: 'https://www.tntsupermarket.com/eng/05000001-dragon-fruit.html',
  ps: 'https://www.pricesmartfoods.com/sm/pickup/rsid/2274/product/dragon-fruit-id-3040', so: 'https://www.saveonfoods.com/sm/pickup/rsid/1982/product/dragon-fruit-id-3040',
};
const form = more => ({ plu: '3040', name: ' Dragon  Fruit ', dept: 'Fruit', sold: 'each', size: '', unit: 'g', weight: '', ours: '2.99', organic: false, links: {}, ...more });
const add = (more, have = new Map()) => newItem(form(more), have, 'a@x.co', '2026-01-02T03:04:05Z', '2026-01-01');

test('every store link gives the number a price check looks for', () => {
  for (const [k, url] of Object.entries(LINKS)) { const l = readLink(k, url); assert.equal(l.id, idOf(k, l.url), k); assert.match(l.name, /dragon fruit/i); assert.doesNotMatch(l.url, /\?/); }
  for (const bad of ['', 'x', LINKS.wm, LINKS.ss.replace('https', 'http'), LINKS.ss.replace('realcanadian', 'fake-'), 'https://www.realcanadiansuperstore.ca/en/search?search-bar=a']) assert.equal(readLink('ss', bad), null, bad);
});
test('a new item can be price checked at the stores it has a link for, and its price is saved', () => {
  const { item } = add({ links: LINKS });
  assert.deepEqual([...new Set(firstTasks([item], ['ss', 'wm', 'tt', 'ps', 'so']).map(t => t.k))], ['ss', 'wm', 'tt', 'ps', 'so']);
  assert.deepEqual(firstTasks([item], ['ss'])[0].at, 'red dragon fruit');
  const o = outcome(item, 'wm', { id: '6000000000001', name: 'Dragon Fruit', url: LINKS.wm, price: 3.5, size: 1, unit: 'each', listed: '$3.50' }, 'at', '2026-01-02', 'a@x.co');
  item.stores.wm = o.next;
  assert.deepEqual([o.kind, calc(item).flag, calc(item).c.wm], ['read', 'Cheapest', 3.5]);
  assert.equal(firstTasks([add({}).item], ['ss', 'wm', 'tt', 'ps', 'so']).length, 0);
});
test('how LFM sells it', () => {
  const of = more => { const { item: i } = add(more); return [i.size, i.unit, i.estLb, i.compareBy, per(i)]; };
  assert.deepEqual(of({}), [1, 'each', null, 'Per 1 each', ' each']);
  assert.deepEqual(of({ sold: 'lb', weight: '.4' }), [1, 'lb', .4, 'Per lb (sold loose)', '/lb']);
  assert.deepEqual(of({ sold: 'pack', size: '450', organic: true }), [450, 'g', .992, 'Per pack of 450 g, organic only', '/450 g']);
  assert.deepEqual(of({ sold: 'pack', size: '3', unit: 'ct' }), [3, 'ct', null, 'Per 3 ct', '/3 ct']);
  assert.deepEqual(of({ sold: 'pack', weight: '9' }), [1, 'pack', null, 'Per pack (no weight on file)', '/pack']);
  assert.equal(add({}).item.name, 'Dragon Fruit');
  assert.equal(add({ ours: '' }).item.ours, null);
});
test('what is refused', () => {
  const have = new Map([['3040', { name: 'Old one' }]]);
  assert.match(add({}, have).error, /already in the list: Old one/);
  assert.match(add({ plu: '0003040' }, have).error, /already/);
  for (const [field, v] of [['plu', '30a'], ['plu', '0'], ['name', ' '], ['dept', ''], ['sold', ''], ['ours', 'abc'], ['ours', '-1'], ['weight', '0']]) assert.equal(add({ [field]: v }).field, field, `${field} ${v}`);
  assert.equal(add({ sold: 'pack', size: 'big' }).field, 'size');
  assert.equal(add({ links: { tt: LINKS.ps } }).field, 'tt');
});
test('column filters', () => {
  assert.deepEqual([null, 1.994, 2, 3.004, 3.01].map(v => fits({ min: 2, max: 3 }, v)), [false, false, true, true, false]);
  assert.deepEqual([null, 2].flatMap(v => [fits({ has: 'yes' }, v), fits({ has: 'no' }, v), fits({ has: '' }, v), fits(undefined, v)]), [false, true, true, true, true, false, true, true]);
  assert.ok(fits({ q: ' APP ' }, 'Gala Apple') && !fits({ q: 'pear' }, 'Gala Apple') && fits({ any: ['Tied'] }, 'Tied') && !fits({ any: ['Tied'] }, 'Undercut') && fits({ any: [] }, 'x'));
});
