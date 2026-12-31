// The price check function, with made-up products and a stand-in for Scrape.do and the database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const code = readFileSync(new URL('../supabase/functions/price-check/index.ts', import.meta.url), 'utf8');
const { READ, idOf, pick, outcome, work } = await import('data:text/javascript,' + encodeURIComponent(code));

const next = d => `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: d } })}</script>`;
const ssTile = (id, title, price, pack, more = {}) => ({ productId: id, title, link: `/en/x/p/${id}`, pricing: { price: String(price), displayPrice: '$' + price, wasPrice: null, ...more.pricing }, packageSizing: pack, ...more });
const ssPage = (...tiles) => next({ initialData: { tiles } });
const each = { price: 1, size: 1, unit: 'each' };

test('Superstore: by weight, by the piece, a bag, out of stock', () => {
  const [a, b, c, d] = READ.ss(ssPage(ssTile('1_KG', 'Apples', 1.62, '$7.71/1kg $3.50/1lb', { pricing: { displayPrice: 'about $1.62' } }), ssTile('2_EA', 'Lemon', 1.5, '1 ea, $1.50/1ea'), ssTile('3_EA', 'Bag', 6, '1.36 kg, $0.44/100g'), ssTile('4_EA', 'Gone', 2, '1 ea', { inventoryIndicator: { indicatorId: 'OUT' } }))).products;
  assert.deepEqual([a.lb, a.est, b.price, b.unit, c.size, c.unit, d.oos], [3.5, true, 1.5, 'each', 1.36, 'kg', true]);
  assert.deepEqual([pick({ unit: 'lb' }, {}, a), pick({ unit: 'lb' }, {}, c)].map(p => [p.price, p.size, p.unit]), [[3.5, 1, 'lb'], [6, 1.36, 'kg']]);
});
test('Walmart: only the chosen store, cents, an average weight is not a pack size', () => {
  const o = (name, line, unit) => ({ usItemId: '9', name, canonicalUrl: '/en/ip/x/9?a=1', priceInfo: { linePrice: line, unitPrice: unit }, availabilityStatusV2: { value: 'IN_STOCK' } });
  const page = (store, ...items) => next({ initialData: { items, storeId: store } });
  assert.throws(() => READ.wm(page('1', o('Kiwi', '65¢', '')), { kind: 'list', page: 1 }), /Port Coquitlam/);
  const read = (...a) => READ.wm(page('1112', o(...a)), { kind: 'list', page: 1 }).products[0];
  const roma = read('Tomato, 0.10 - 0.14 KG', '65¢', '54.0 ¢/100g'), bag = read('Onions, 3 lb bag', '$3.24', '');
  assert.deepEqual([roma.price, roma.est, roma.g100, bag.size, bag.unit, bag.url], [0.65, true, 0.54, 3, 'lb', 'https://www.walmart.ca/en/ip/x/9']);
});
test('PriceSmart and Save-On-Foods: only the chosen store, average price goes by weight', () => {
  const page = store => `<script>window.__PRELOADED_STATE__=${JSON.stringify({ a: '"}{', stores: { activeStoreDetails: { retailerStoreId: store } }, product: { sku: '5', name: 'Pears - Red', price: '$1.84 avg/ea', unitPrice: '$0.44/100g', available: true, unitOfSize: { size: 420, abbreviation: 'g' } } })};window.b={}</script>`;
  for (const [k, id, other, at] of [['ps', '2274', '928', 'pricesmartfoods'], ['so', '928', '2274', 'saveonfoods']]) {
    assert.throws(() => READ[k](page(other), { k, kind: 'item', page: 1 }), /was not for/);
    const p = READ[k](page(id), { k, kind: 'item', page: 1 }).products[0];
    assert.deepEqual([p.g100, p.est, idOf(k, p.url), new URL(p.url).host], [0.44, true, '5', `www.${at}.com`]);
  }
});
test('An item sold by the piece takes the firm price for the piece, never an average one', () => {
  const p = { price: 2, est: false, lb: null, g100: null, size: 1, unit: 'each' };
  assert.equal(pick({ unit: 'each' }, each, p).price, 2);
  assert.equal(pick({ unit: 'each' }, each, { ...p, est: true, lb: 3 }).unit, 'lb');
  assert.deepEqual([pick({ unit: 'pack' }, { size: 3, unit: 'ct' }, p).size], [3]);
});
test('Not listed clears the price of an exact link, but keeps one typed by hand or never matched to a link', () => {
  const s = { price: 2, size: 1, unit: 'lb', product: 'Kiwi', url: 'https://www.realcanadiansuperstore.ca/en/k/p/7_KG' }, go = s => outcome({ stores: { ss: s }, unit: 'lb' }, 'ss', null, 'now', 'today', 'me').next;
  assert.equal(go(s).price, null);
  assert.equal(go({ ...s, manual: true }).price, 2);
  assert.equal(go({ ...s, url: null }).price, 2);
  const old = { ...s, storeShown: 'Old branch' };
  assert.deepEqual([go(old).storeShown, go({ ...old, url: null }).storeShown, go({ ...old, url: null, price: null }).storeShown], [null, 'Old branch', null]);
});

// A whole check. pages: what each job answers, by what it asked for
function world(items, pages, { credits = 1000, stores = ['ss'] } = {}) {
  const w = { check: { id: 1, plus: items.map(i => i.plu), stores, by_email: 'a@x.co', state: null, status: 'running' }, saved: [], jobs: [], clock: 1e12 };
  w.db = {
    claim: async () => (w.check.status === 'running' ? structuredClone(w.check) : null), running: async () => w.check.status === 'running',
    items: async () => structuredClone(items), save: async c => { w.saved.push(...structuredClone(c)); }, update: async (id, row) => { Object.assign(w.check, structuredClone(row)); },
  };
  w.ask = async (path, body) => {
    if (path === 'me') return { AvaliableCredits: credits };
    if (body) { w.jobs.push(body.Targets[0]); return { JobID: String(w.jobs.length - 1), TaskIDs: ['t'] }; }
    return { Status: 'success', StatusCode: 200, ...pages(w.jobs[+path.split('/')[1]]) };
  };
  w.go = () => work({ db: w.db, ask: w.ask, now: () => (w.clock += 10), sleep: async () => { w.clock += 2500; } });
  return w;
}
const item = (n, more) => ({ plu: String(n), name: 'Item ' + n, unit: 'each', size: 1, stores: { ss: { ...each, product: 'P' + n, url: `https://www.realcanadiansuperstore.ca/en/x/p/${n}_EA`, ...more } } });

test('Few items: each is searched, and the new price is saved with who asked', async () => {
  const w = world([item(1), item(2)], url => ({ Content: ssPage(ssTile(/=P1&/.test(url) ? '1_EA' : '8_EA', 'x', 3, '1 ea')) }));
  await w.go();
  assert.equal(w.check.status, 'done'); assert.match(w.check.message, /1 read, 1 not found/);
  assert.deepEqual(w.saved.map(c => c.patch.stores.ss.price), [3, null]);
  assert.deepEqual([w.saved[0].log[0].by, w.saved[0].log[0].to], ['a@x.co', [3, 1, 'each']]);
});
test('Many items: the lists are read page after page, and what they lack is looked up', async () => {
  const items = Array.from({ length: 60 }, (_, i) => item(i + 1)), tile = i => ssTile(i + '_EA', 'P' + i, 4, '1 ea');
  const w = world(items, url => ({ Content: /search/.test(url) ? ssPage(tile(60)) : /28194/.test(url) ? ssPage(...Array.from({ length: /page=2/.test(url) ? 10 : 49 }, (_, i) => tile(i + (/page=2/.test(url) ? 50 : 1)))) : ssPage(tile(900)) }));
  for (let i = 0; i < 5 && w.check.status === 'running'; i++) await w.go();
  assert.equal(w.check.status, 'done');
  assert.equal(w.saved.filter(c => c.patch.stores.ss.price === 4).length, 60);
  assert.equal(w.jobs.filter(j => /search/.test(j)).length, 1);
});
test('A page that keeps failing changes no price', async () => {
  const w = world([item(1)], () => ({ StatusCode: 502, Content: '' }));
  await w.go();
  assert.equal(w.jobs.length, 3); assert.equal(w.saved.length, 0); assert.match(w.check.message, /1 could not be opened/);
});
test('Too few credits: nothing is asked of a store; stopped: it stops', async () => {
  const w = world([item(1)], () => ({}), { credits: 5 });
  await w.go();
  assert.equal(w.check.status, 'error'); assert.equal(w.jobs.length, 0);
  const v = world([item(1)], () => { v.check.status = 'stopped'; return { Status: 'queued' }; });
  assert.equal(await v.go(), 'stopped'); assert.equal(v.saved.length, 0);
});

test('The unit beside a price: LFM\'s own, est. through an average weight, unsure when a pack hides the count', async () => {
  const { per } = await import('../js/pricecalc.js'), lb = { size: 1, unit: 'lb' };
  assert.deepEqual([per(lb), per({ size: 170, unit: 'g' }), per({ size: 1, unit: 'each' }), per({ size: 3, unit: 'ct' })], ['/lb', '/170 g', ' each', '/3 ct']);
  assert.deepEqual([per(lb, { unit: 'g' }), per(lb, { unit: 'each' }), per({ size: 4, unit: 'ct' }, { unit: 'pack' }), per({ size: 1, unit: 'pack' }, { unit: 'pack' })], ['/lb', '/lb est.', ' unit unsure', '/pack']);
});

test('Converted to lb: only items that show another figure per lb, and one by the piece once its weight is typed', async () => {
  const { converted } = await import('../js/pricecalc.js'), it = (size, unit, s, more) => ({ name: 'x', ours: 1, size, unit, stores: { ss: { listed: '', ...s } }, ...more });
  const one = { price: 2, size: 1, unit: 'each' };
  assert.deepEqual([it(1, 'lb', { price: 2, size: 1, unit: 'lb' }), it(3, 'lb', { price: 6, size: 3, unit: 'lb' }), it(1, 'each', one), it(1, 'each', one, { lbOne: .5 }), it(1, 'lb', { price: null })].map(converted), [false, true, false, true, false]);
});
