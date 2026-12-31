// Price check: reads today's produce prices at five stores through Scrape.do and saves them in price_items.
// Deploy as the Supabase Edge Function "price-check" with "Verify JWT" OFF, and the secret SCRAPE_DO_TOKEN.
// Nobody needs to sign in to call it, because a call carries nothing: it only goes on with a check that staff
// (or the weekly schedule) already put in price_checks, and only one call at a time can work on it.
// A function may run 150 seconds and use 2 seconds of processor time, so a check is done in several calls:
// the website calls while it is open, and supabase/price-check.sql calls every minute.
// Plain JavaScript on purpose, so tests/pricecheck.test.mjs can load this file as it is.

// To use another branch: change its name here and in js/pricecalc.js, and its number in STORE
const BRANCH = { ss: 'Pitt Meadows', wm: 'Port Coquitlam', tt: 'Richmond (Lansdowne)', ps: 'Richmond (Ackroyd)', so: 'Maple Ridge (West)' };
const STORE = { ss: '1555', wm: '1112', tt: 'LDFS', ps: '2274', so: '928' };
const TT_PICK = { near: 'V6X 3A4', name: 'Lansdowne' }; // T&T has no store number in its address: the store is picked on the page
const NAME = { ss: 'Superstore', wm: 'Walmart', tt: 'T&T', ps: 'PriceSmart', so: 'Save-On-Foods' };
const SS = 'https://www.realcanadiansuperstore.ca', WM = 'https://www.walmart.ca', TT = 'https://www.tntsupermarket.com/eng/';
// PriceSmart and Save-On-Foods are one company with one kind of website
const PS = { ps: `https://www.pricesmartfoods.com/sm/pickup/rsid/${STORE.ps}/`, so: `https://www.saveonfoods.com/sm/pickup/rsid/${STORE.so}/` };
const PS_LISTS = ['fresh-fruit-id-30682', 'fresh-vegetables-id-30694', 'salad-kits-greens-essentials-id-30717'];
// The produce pages of each store. One page lists 30 to 48 products for the price of one product page.
const LISTS = {
  ss: ['fresh-fruits/c/28194', 'fresh-vegetables/c/28195', 'herbs/c/28197', 'packaged-salad-dressing/c/28196', 'fresh-cut-fruits-vegetables/c/28198'],
  wm: ['fresh fruit', 'fresh vegetables'],
  tt: ['fruits-vegetables'],
  ps: PS_LISTS, so: PS_LISTS,
};
const COST = { ss: 10, wm: 10, tt: 25, ps: 1, so: 1 };          // Scrape.do credits for one page
const LIST_COST = { ss: 170, wm: 100, tt: 25, ps: 20, so: 20 };  // about, for all the produce pages of a store
const FEW = { ss: 10, wm: 8, tt: 0, ps: 15, so: 15 };            // up to this many items: open each product instead of the lists

// ---- what to ask Scrape.do for ----
const run = js => ({ Action: 'Execute', Execute: js }), pause = ms => ({ Action: 'Wait', Timeout: ms });
const until = (js, ms) => ({ Action: 'WaitForFunction', Function: js, Timeout: ms });
// T&T shows prices only after a store is picked, so this picks the store by clicks and scrolls through the whole list.
const TT_STEPS = [
  pause(5000), { Action: 'Click', Selector: 'button[aria-label=Pickup]' },
  until(`!!document.querySelector("input[placeholder='Enter Postal Code']")`, 12000), pause(2500),
  run(`(()=>{const i=document.querySelector("input[placeholder='Enter Postal Code']");i.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'${TT_PICK.near}');i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,bubbles:true}));return i.value})()`),
  pause(1000), { Action: 'Click', Selector: 'div[class*=pickup-searchBtn]' },
  until(`[...document.querySelectorAll('[class*=pickup-storeName]')].some(x=>/^${TT_PICK.name}/.test(x.innerText))`, 15000), pause(500),
  run(`(()=>{const e=[...document.querySelectorAll('form *')].filter(x=>/^${TT_PICK.name} Store/i.test((x.innerText||'').trim())).sort((a,b)=>a.innerText.length-b.innerText.length||1)[0];if(!e)return 'no such store';e.click();return 'clicked'})()`),
  pause(1200), run(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()==='Confirm');b.click();return 'ok'})()`), pause(8000),
  ...Array.from({ length: 9 }, () => [run('window.scrollTo(0,document.body.scrollHeight-1600)'), pause(2200)]).flat(),
];
export function jobFor(t) {
  const page = t.page > 1 ? t.page : 0, q = encodeURIComponent(t.at);
  if (t.k === 'ss') return { Targets: [t.kind === 'list' ? `${SS}/en/food/fruits-vegetables/${t.at}?storeId=${STORE.ss}${page ? `&page=${page}` : ''}` : `${SS}/en/search?search-bar=${q}&storeId=${STORE.ss}`], GeoCode: 'ca', Super: true };
  if (t.k === 'wm') return { Plugin: { Key: 'walmart/store', Params: [{ url: t.kind === 'list' ? `${WM}/en/search?q=${q}&catId=10019_6000194327370${page ? `&page=${page}` : ''}` : t.at, storeid: STORE.wm }] } };
  // The plain request is the cheap one; a page that refused it is asked for again the dearer way
  if (PS[t.k]) return { Targets: [t.kind === 'list' ? `${PS[t.k]}categories/fruits-vegetables/${t.at}${page ? `?page=${page}&skip=${(page - 1) * 30}` : ''}` : `${PS[t.k]}product/${t.at}`], GeoCode: 'ca', ...(t.tries ? { Super: true } : {}) };
  return { Targets: [`${TT}product-categories/tt-fruits-vegetables.html`], GeoCode: 'ca', Super: true, Timeout: 120000, Render: { WaitUntil: 'load', ReturnJSON: true, PlayWithBrowser: TT_STEPS } };
}

// ---- reading a page ----
// Every reader gives { products: [{ id, name, url, price, est, lb, g100, size, unit, listed, sale, oos }], more }.
// price = what one costs; est = that is only an average; lb and g100 = the price by weight; size + unit = what a firm price is for.
const walk = (o, is, out = []) => { if (o && typeof o === 'object') { if (!Array.isArray(o) && is(o)) out.push(o); else for (const v of Object.values(o)) walk(v, is, out); } return out; };
const num = v => { const n = parseFloat(String(v ?? '').replace(/[^\d.]/g, '')); return n > 0 ? n : null; };
const cash = s => { const n = num(s); return n && /¢/.test(s) ? n / 100 : n; }; // "65¢", "$1.65"
const WEIGHT = { lb: 'lb', lbs: 'lb', kg: 'kg', g: 'g', gram: 'g', oz: 'oz' };
// The weight written in a name ("3 lb bag"), but not a range ("0.10 - 0.14 KG"), which is only an average
function weightIn(name) {
  const m = [...name.replace(/~?[\d.]+\s*-\s*[\d.]+\s*kg/gi, '').matchAll(/(\d*\.?\d+)\s*(lbs?|kg|g|oz)\b/gi)].pop();
  return m && +m[1] ? { size: +m[1], unit: WEIGHT[m[2].toLowerCase()] } : null;
}
const byWeight = s => { // "$7.71/1kg $3.50/1lb", "54.0 ¢/100g"
  const one = rx => { const m = rx.exec(s || ''); return m ? cash(m[1]) : null; }, kg = one(/([$]?[\d.]+\s*¢?)\s*\/\s*1?\s*kg/i);
  return { lb: one(/([$]?[\d.]+\s*¢?)\s*\/\s*1?\s*lb/i), g100: one(/([$]?[\d.]+\s*¢?)\s*\/\s*100\s*g/i) ?? (kg && kg / 10) };
};
const nextData = html => { const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html); if (!m) throw new Error('no data on the page'); return JSON.parse(m[1]).props.pageProps; };
// The first complete {…} from i
function objectAt(s, i) {
  let depth = 0, str = false;
  for (let n = i; n < s.length; n++) {
    const c = s.charCodeAt(n);
    if (str) { if (c === 92) n++; else if (c === 34) str = false; } else if (c === 34) str = true; else if (c === 123) depth++; else if (c === 125 && !--depth) return JSON.parse(s.slice(i, n + 1));
  }
  throw new Error('no data on the page');
}

export const READ = {
  ss(html) {
    const all = walk(nextData(html), o => o.productId && o.pricing);
    return { more: all.length >= 45, products: all.map(o => {
      const p = o.pricing, pack = String(o.packageSizing || ''), m = /^([\d.]+)\s*(kg|g|ea|lb|oz)\b/.exec(pack), est = /about/i.test(p.displayPrice || '');
      return { id: String(o.productId), name: o.title.trim(), url: SS + o.link, price: num(p.price), est, ...(m ? {} : byWeight(pack)), size: m ? +m[1] : 1, unit: m && m[2] !== 'ea' ? m[2] : m && +m[1] > 1 ? 'ct' : 'each',
        listed: [p.displayPrice, pack, p.wasPrice && `was ${p.wasPrice}`, o.deal?.text].filter(Boolean).join(', '), sale: !!p.wasPrice, oos: o.inventoryIndicator?.indicatorId === 'OUT' };
    }) };
  },
  wm(html, t) {
    const d = nextData(html);
    if (!new RegExp(`"storeId":\\s*"${STORE.wm}"|"storeIds":\\s*\\["${STORE.wm}"`).test(html)) throw new Error(`the page was not for Walmart ${BRANCH.wm}`);
    const one = d.initialData?.data?.product, all = (t.kind === 'list' ? walk(d.initialData, o => o.usItemId && o.priceInfo) : one ? [one] : []).filter(o => !o.sellerName || /walmart/i.test(o.sellerName));
    const total = +(/"aggregatedCount":(\d+)/.exec(html) || [])[1] || 0;
    return { more: all.length > 0 && t.page * 40 < total && t.page < 8, products: all.map(o => {
      const p = o.priceInfo, unit = typeof p.unitPrice === 'string' ? p.unitPrice : p.unitPrice?.priceString || '', line = p.linePrice || p.currentPrice?.priceString || '';
      const est = /[\d.]+\s*-\s*[\d.]+\s*kg/i.test(o.name), w = est ? null : weightIn(o.name), ct = /(\d+)\s*(?:ct|count|pk|pack)\b|pack of (\d+)/i.exec(o.name), was = typeof p.wasPrice === 'string' ? p.wasPrice : p.wasPrice?.priceString;
      return { id: String(o.usItemId), name: o.name, url: WM + (o.canonicalUrl || `/en/ip/${o.usItemId}`).split('?')[0], price: cash(line), est, ...(est ? byWeight(unit) : {}), ...(w || { size: ct ? +(ct[1] || ct[2]) : 1, unit: ct ? 'ct' : 'each' }),
        listed: [line, unit, was && `was ${was}`].filter(Boolean).join(', '), sale: !!was, oos: /OUT_OF_STOCK|NOT_AVAILABLE/.test(o.availabilityStatusV2?.value || o.availabilityStatus || '') };
    }) };
  },
  tt(text) {
    const seen = new Map();
    for (const r of JSON.parse(text).networkRequests || []) {
      const head = Object.fromEntries(Object.entries(r.request_headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
      if (!/graphql/.test(r.url) || head['x-pickup-store-code'] !== STORE.tt) continue; // the first answers are for another store
      let body; try { body = JSON.parse(r.response_body); } catch { continue; }
      for (const o of walk(body, o => o.sku && o.price_range)) seen.set(String(o.sku), o);
    }
    if (seen.size < 100) throw new Error(`the list for T&T ${BRANCH.tt} did not load`);
    return { more: false, products: [...seen.values()].map(o => {
      const price = o.price_range.minimum_price.final_price.value, lb = o.weight_uom === 'lb' ? price : null, w = weightIn(o.name), was = num(o.was_price);
      return { id: String(o.sku), name: o.name.trim(), url: `${TT}${o.url_key}.html`, price, est: false, lb, g100: null, ...(w || { size: 1, unit: 'each' }), listed: `$${price.toFixed(2)}${lb ? '/lb' : ''}${was ? `, was $${was.toFixed(2)}` : ''}`, sale: !!was, oos: o.stock_status !== 'IN_STOCK' };
    }) };
  },
  ps: pattison, so: pattison,
};
function pattison(html, t) {
  const i = html.indexOf('window.__PRELOADED_STATE__=');
  if (i < 0) throw new Error('no data on the page');
  const d = objectAt(html, i + 27);
  if (String(d.stores?.activeStoreDetails?.retailerStoreId) !== STORE[t.k]) throw new Error(`the page was not for ${NAME[t.k]} ${BRANCH[t.k]}`);
  const all = t.kind === 'list' ? Object.values(d.search?.productCardDictionary || {}) : d.product?.sku ? [d.product] : [];
  return { more: t.page * 30 < (d.search?.pagination?.category?.totalItems || 0), products: all.map(o => {
    const line = o.price || '', est = /avg/i.test(line), s = o.unitOfSize || {}, unit = WEIGHT[String(s.abbreviation || '').toLowerCase()], w = byWeight(line);
    return { id: String(o.sku), name: o.name, url: `${PS[t.k]}product/${slug(o.name)}-id-${o.sku}`, price: num(line), est, lb: w.lb, g100: w.g100 ?? (est ? byWeight(o.unitPrice).g100 : null), size: unit && s.size ? s.size : 1, unit: unit && s.size ? unit : 'each',
      listed: [line, o.unitPrice, o.wasPrice && o.wasPrice !== line && `was ${o.wasPrice}`].filter(Boolean).join(', '), sale: !!o.wasPrice && o.wasPrice !== line, oos: o.available === false };
  }) };
}
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---- which product is an item's, and which of its prices counts ----
const ID = { ss: /\/p\/(\w+)/, wm: /\/ip\/(?:[^/]+\/)?(\d+)/, tt: /\/eng\/(\d+)-/, ps: /\/product\/.*id-(\d+)/, so: /\/product\/.*id-(\d+)/ };
export const idOf = (k, url) => (ID[k].exec(url || '') || [])[1] || null;
const same = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const known = (it, k) => { const s = it.stores?.[k]; return !!s && !!(idOf(k, s.url) || s.product); };
export function match(it, k, found) {
  const s = it.stores[k], id = idOf(k, s.url);
  return (id && found[id]) || (s.product && Object.values(found).find(p => same(p.name) === same(s.product))) || null;
}
// Per lb first, then per 100 g, then the size on the pack, then each. An item LFM sells by the piece takes a firm price for the piece.
export function pick(it, old, p) {
  const count = u => ['each', 'ct', 'pack', 'bunch'].includes(u), firm = p.price && !p.est && !p.lb;
  const piece = () => ({ price: p.price, ...(count(old.unit) && old.size ? { size: old.size, unit: old.unit } : count(p.unit) ? { size: p.size, unit: p.unit } : { size: 1, unit: 'each' }), basis: p.est ? 'estimated each price' : 'each or pack price' });
  if (count(it.unit) && firm && (count(p.unit) || count(old.unit))) return piece();
  if (p.lb) return { price: p.lb, size: 1, unit: 'lb', basis: 'per lb price' };
  if (p.g100) return { price: p.g100, size: 100, unit: 'g', basis: 'per 100 g price' };
  if (firm && !count(p.unit)) return { price: p.price, size: p.size, unit: p.unit, basis: 'price for the size listed' };
  return p.price ? piece() : null;
}
const val = s => (s?.price == null ? null : [s.price, s.size, s.unit]);
// What a check changes for one item at one store, or null for nothing. p = its product today, null if the store doesn't list it.
export function outcome(it, k, p, at, day, by) {
  const s = it.stores?.[k] || {}, tried = { ...s, at, lastTry: day }, got = p && !p.oos ? pick(it, s, p) : null;
  let next;
  if (got) next = { ...tried, ...got, date: day, product: p.name.slice(0, 160), url: idOf(k, s.url) === p.id ? s.url : p.url, listed: p.listed, sale: p.sale, live: at, miss: false, oos: false, away: false, manual: false, storeShown: null, note: `Read from the store's page, ${BRANCH[k]}.${s.near ? ' Closest match.' : ''}` };
  // Typed by hand, or never tied to an exact product: the old price stays, with its old date
  else if (s.manual || !idOf(k, s.url)) next = { ...s, lastTry: day, miss: true, ...(s.price == null && { date: day, storeShown: null }) };
  else next = { ...tried, price: null, listed: '', live: null, date: day, miss: true, oos: !!p?.oos, away: false, storeShown: null, note: p?.oos ? `Out of stock at ${BRANCH[k]}.` : `Not listed at ${BRANCH[k]}.` };
  const from = val(s), to = val(next);
  return { kind: got ? 'read' : p?.oos ? 'oos' : 'miss', next, log: JSON.stringify(from) === JSON.stringify(to) ? [] : [{ f: k, from, to, by, at, via: 'check' }] };
}

// ---- one call ----
export function firstTasks(items, stores) {
  return stores.flatMap(k => {
    const mine = items.filter(it => known(it, k));
    if (!mine.length) return [];
    return mine.length > FEW[k] ? LISTS[k].map(at => ({ k, kind: 'list', at, page: 1 })) : single(mine, k);
  });
}
const single = (items, k) => {
  const at = items.map(it => { const s = it.stores[k], id = idOf(k, s.url); return k === 'ss' ? s.product || it.name : k === 'wm' ? id && s.url : id && s.url.split('/product/')[1]; });
  return [...new Set(at.filter(Boolean))].map(at => ({ k, kind: 'item', at, page: 1 }));
};
const guess = tasks => tasks.reduce((n, t) => n + (t.kind === 'list' ? LIST_COST[t.k] / LISTS[t.k].length : COST[t.k]), 0);
const wait = ms => new Promise(r => setTimeout(r, ms));

// db: { claim(), items(plus), save(changes), update(id, row), running(id) }; ask(path, body) = Scrape.do. Both are stand-ins in the test.
export async function work({ db, ask, now = Date.now, sleep = wait }) {
  const start = now(), check = await db.claim();
  if (!check) return 'nothing to do';
  const st = check.state || { tasks: null, found: {}, shut: [], sum: {}, bad: {} };
  const keep = (more = {}) => db.update(check.id, { state: st, done: (st.tasks || []).filter(t => t.over).length, total: (st.tasks || []).length, ...more });
  const end = (status, message) => db.update(check.id, { status, message, state: null, locked_until: null, ended_at: new Date(now()).toISOString() });
  try {
    if (!st.tasks) {
      st.tasks = firstTasks(await db.items(check.plus), check.stores);
      if (!st.tasks.length) return await end('done', 'None of these items has a product at these stores yet. Press Add on a store price and paste the product link.');
      const need = Math.round(guess(st.tasks)), left = (await ask('me')).AvaliableCredits; // spelled this way by Scrape.do
      if (left != null && left < need) return await end('error', `Not enough Scrape.do credits: this check needs about ${need} and ${left} are left. No price was changed.`);
      await keep();
    }
    let read = 0;
    while (now() - start < 100e3 && read < 12) {
      if (!(await db.running(check.id))) return 'stopped';
      let news = false;
      for (const t of st.tasks.filter(t => t.job && !t.over)) {
        const r = await ask(`jobs/${t.job}/${t.task}`);
        if (!['success', 'error'].includes(r.Status)) { if (now() - t.sent > 6e5) retry(t, 'it took too long'); continue; }
        news = true; read++;
        if (+r.StatusCode === 404 && t.kind === 'item') { t.over = true; continue; }
        try {
          if (r.Status !== 'success' || +r.StatusCode >= 400) throw new Error(`the store answered ${r.StatusCode || 'with an error'}`);
          const { products, more } = READ[t.k](r.Content || '', t);
          if (t.kind === 'list' && t.page === 1 && !products.length) throw new Error('the page was empty');
          const f = st.found[t.k] ||= {};
          products.forEach(p => { f[p.id] ||= p; });
          t.over = true;
          if (t.kind === 'list' && more && products.length && t.page < 15) st.tasks.push({ k: t.k, kind: 'list', at: t.at, page: t.page + 1 });
        } catch (e) { retry(t, e.message); }
      }
      for (const k of check.stores.filter(k => !st.shut.includes(k) && st.tasks.filter(t => t.k === k).every(t => t.over))) { await shut(k); news = true; }
      if (st.shut.length === check.stores.length) return await finish();
      for (const t of st.tasks.filter(t => !t.job && !t.over).slice(0, Math.max(0, 3 - st.tasks.filter(t => t.job && !t.over).length))) {
        const r = await ask('jobs', jobFor(t));
        if (!r.JobID) throw new Error(`Scrape.do said: ${r.Error || r.Message || 'no answer'}`);
        Object.assign(t, { job: r.JobID, task: r.TaskIDs[0], sent: now() }); news = true;
      }
      if (news) await keep();
      await sleep(2500);
    }
    await keep({ locked_until: null });
    return 'to be continued';
  } catch (e) { await end('error', `The check stopped: ${e.message}. Prices read before that are saved.`); return 'error'; }

  function retry(t, why) { t.tries = (t.tries || 0) + 1; t.job = null; if (t.tries > 2) { t.over = true; t.failed = why; if (t.kind === 'list') st.bad[t.k] = why; else (st.lost ||= []).push(`${t.k}|${t.at}`); } }
  // A store is done: look up what its lists didn't show, then save every item
  async function shut(k) {
    const items = (await db.items(check.plus)).filter(it => known(it, k)), found = st.found[k] || {}, mine = st.tasks.filter(t => t.k === k);
    if (mine.some(t => t.kind === 'list') && !mine.some(t => t.kind === 'item') && !st.bad[k] && k !== 'tt') {
      const more = single(items.filter(it => idOf(k, it.stores[k].url) && !match(it, k, found)), k);
      if (more.length) { st.tasks.push(...more); return; }
    }
    const at = new Date(now()).toISOString(), day = new Date(now()).toLocaleDateString('en-CA', { timeZone: 'America/Vancouver' }), n = st.sum[k] = { read: 0, oos: 0, miss: 0, kept: 0 }, changes = [];
    for (const it of items) {
      const p = match(it, k, found);
      if (!p && (st.bad[k] || single([it], k).some(t => st.lost?.includes(`${k}|${t.at}`)))) { n.kept++; continue; } // the page failed: that says nothing about the item
      const o = outcome(it, k, p, at, day, check.by_email);
      n[o.kind]++;
      changes.push({ plu: it.plu, patch: { stores: { [k]: o.next }, checkedAt: at, checked: day }, log: o.log });
    }
    if (changes.length) await db.save(changes);
    st.shut.push(k);
  }
  function finish() {
    const text = check.stores.map(k => { const n = st.sum[k]; return `${NAME[k]}: ${n.read} read${n.oos ? `, ${n.oos} out of stock` : ''}${n.miss ? `, ${n.miss} not found` : ''}${n.kept ? `, ${n.kept} could not be opened${st.bad[k] ? ` (${st.bad[k]})` : ''}` : ''}`; }).join('. ');
    return end('done', text + '.');
  }
}

// ---- the real database and Scrape.do ----
function live(env) {
  const url = env('SUPABASE_URL'), key = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default || env('SUPABASE_SERVICE_ROLE_KEY'), token = env('SCRAPE_DO_TOKEN');
  const rest = async (method, path, body) => {
    const r = await fetch(`${url}/rest/v1/${path}`, { method, headers: { apikey: key, ...(key.startsWith('ey') ? { Authorization: `Bearer ${key}` } : {}), 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body && JSON.stringify(body) });
    const t = await r.text();
    if (!r.ok) throw new Error(`the database said ${r.status} ${t.slice(0, 200)}`);
    return t ? JSON.parse(t) : null;
  };
  return {
    db: {
      claim: async () => {
        const now = new Date().toISOString();
        return (await rest('PATCH', `price_checks?status=eq.running&or=(locked_until.is.null,locked_until.lt.${now})`, { locked_until: new Date(Date.now() + 150e3).toISOString() }))[0];
      },
      running: async id => (await rest('GET', `price_checks?id=eq.${id}&select=status`))[0]?.status === 'running',
      items: async plus => { const all = new Set(plus); return (await rest('GET', 'price_items?select=data&order=plu')).map(r => r.data).filter(i => all.has(i.plu)); },
      save: changes => rest('POST', 'rpc/price_save', { changes }),
      update: (id, row) => rest('PATCH', `price_checks?id=eq.${id}&status=eq.running&select=id`, row),
    },
    ask: async (path, body) => {
      if (!token) throw new Error('the Scrape.do key is not saved in Supabase yet');
      const r = await fetch(`https://q.scrape.do/api/v1/${path}`, { method: body ? 'POST' : 'GET', headers: { 'X-Token': token, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
      if (r.status === 401) throw new Error('Scrape.do did not accept the key');
      return r.json();
    },
  };
}
if (globalThis.Deno) Deno.serve(req => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  EdgeRuntime.waitUntil(work(live(k => Deno.env.get(k))).then(r => console.log(r), e => console.error(e)));
  return new Response('{"ok":true}', { headers: { ...cors, 'Content-Type': 'application/json' } });
});
