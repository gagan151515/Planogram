// Data: product library, seed layouts, and saved state.
// Saving goes through storage.js so it can be swapped for a shared backend later.
import { advisor } from './suggest.js';
import { loadState, saveState } from './storage.js';
import { loadItems, loadSales } from './sales.js';
import { ownPhotos } from './listedit.js';
import { can, canStore } from './access.js';
import { toProducts, sizeOf, drawPack, goodId, FROM_OLD } from './goods.js';
import { entranceDown, narrowCoolers } from './plan.js';
import { flowFill, wideOf } from './flow.js';
import { frozenUnits, glassFreezers, produceCooler } from './fixtures.js';
import { measureNotes, islandsOff } from './islands.js';
import { openHeights } from './heights.js';
export { remote } from './storage.js';
import { loadLibrary, libFor, useSizes, factsOf, syncItem, keepTypedSizes, applyToProducts } from './products.js';

export const STORE_SEED = [
  // Real Langley Farm Market stores: [name, aisle count]. No addresses on the site (Gagan's ask).
  // GUESS: aisle counts are still the mockup samples until real floor plans arrive.
  ['LFM Coquitlam', 8],
  ['LFM Burnaby', 10],
  ['LFM Pitt Meadows', 8],
  ['LFM Maple Ridge (207 St)', 6],
  ['LFM Maple Ridge (Lougheed)', 9],
  ['LFM Richmond', 7],
];

// GUESS: measurements until real ones arrive. Taken from the old planner export.
export const DIMS = {
  aisleSecW: 304.8,    // cm per aisle section (planner.json "Aisle 1")
  aisleShelfH: 34,     // cm clear height per shelf
  aisleShelves: 5,
  aisleSections: 3,
  doorW: 76.2,         // cm per cooler door (planner.json "Dairy Cooler")
  doorShelfH: 40.1,
  doorShelves: 5,
  coolerDoors: 19,     // planner.json has 19 doors (mockup showed 16)
  mdSecW: 243.84,      // multideck section
  mdShelfH: 27.9,
  mdSections: 3,
  endcapW: 121.92,     // 4 ft endcap
  endcapShelves: 7,
  endcapEye: [2, 3],   // 3rd and 4th shelf from the top
};

// GUESS: categories of the products in data/library.json, from their id ranges and names, until the products list says better.
function catOf(id, name) {
  const n = +id.slice(1);
  if (/vinegar/i.test(name) && n < 22) return 'oils';
  if (/ketchup/i.test(name)) return 'sauces';
  if (n <= 21) return 'canned';
  if (n <= 32) return 'pasta';
  if (n <= 36) return 'oils';
  if (n <= 41) return 'canned';
  if (n <= 43) return 'snacks';
  if (n <= 64) return 'sauces';
  if (n <= 66) return 'canned';
  if (n <= 70) return n <= 68 ? 'breakfast' : 'canned';
  if (n <= 72) return 'breakfast';
  if (n <= 87) return 'snacks';
  if (n <= 114) return 'sweets';
  if (n <= 121) return 'snacks';
  return 'drinks';
}

export const P = {};      // id -> {id,name,brand,w,h,cat,src,color}, and from the products list {plu,sub,units}
export const PIDS = [];   // what can go on a shelf: the library's planogram products, then the products list

// ---------- the products list (js/goods.js) ----------
// 'loading', 'ready', 'none' (never sent) or 'error'. It loads after the screens open, so they don't wait for it.
export let goodsState = 'loading';
let goodsDone;
export const goodsReady = new Promise(res => { goodsDone = res; });
function addProduct(g) {
  if (P[g.id]) { const p = P[g.id], was = p.name; Object.assign(p, g); if (was !== p.name && p.redraw) p.redraw(); return; }
  const lib = libFor(g.plu), p = P[g.id] = { color: '#d9d2c5', est: true, ...g };
  let url = null; // drawn the first time it is on screen
  Object.defineProperty(p, 'src', { get: () => ownPhotos[p.plu] || lib && lib.photo || (f => f && f.front && f.photo)(factsOf(p.plu)) || (url = url || URL.createObjectURL(new Blob([drawPack(p)], { type: 'image/svg+xml' }))) });
  p.redraw = () => { url = null; };
}
export function addGoods(rows) {
  const aisle = Object.fromEntries(PIDS.map(id => [id, 1]));
  toProducts(rows, plu => { const l = libFor(plu); return l && l.aisle ? l : null; }).forEach(g => { addProduct(g); if (!aisle[g.id]) { aisle[g.id] = 1; PIDS.push(g.id); } });
}
// The list with what staff changed on it. An item that was taken off is not offered any more, but stays on the shelves it is on.
export function useList(d) {
  feed = d; advise = null;
  d.edits.filter(e => e.off).forEach(e => { const lib = libFor(e.plu), i = PIDS.indexOf(lib && lib.aisle ? lib.id : goodId(e.plu)); if (i >= 0) PIDS.splice(i, 1); });
  addGoods(d.items); applyToProducts(P);
}
// Every shelf of a store, wherever it is.
function eachBlock(o, fn) { if (!o || typeof o !== 'object') return; if (Array.isArray(o.blocks)) o.blocks.forEach(fn); else Object.entries(o).forEach(([k, v]) => { if (!/^(plan|planDraft|goods)$/.test(k)) eachBlock(v, fn); }); }
// A store keeps the name and category of the products it uses, so its shelves can be drawn
// before the list has loaded, and after an item has dropped out of it.
export function keepGoods(st) {
  const used = {};
  eachBlock(st, b => { const p = P[b.id]; if (p && b.id === goodId(p.plu)) used[b.id] = [p.name, p.brand, p.cat, p.sub]; else if (st.goods && st.goods[b.id]) used[b.id] = st.goods[b.id]; });
  if (Object.keys(used).length) st.goods = used; else delete st.goods;
}
export function useKept(st) { Object.entries(st.goods || {}).forEach(([id, [name, brand, cat, sub]]) => P[id] || addProduct({ id, plu: id.slice(1), name, brand, cat, sub, ...sizeOf(id.slice(1), name, cat, sub) })); }
// Should this store list a product it doesn't carry: { say, why, money } (js/suggest.js), null if it isn't in the list.
let feed = null, advise = null, rowOf = null;
export function adviceFor(p, store) {
  if (!feed || !p.plu) return null;
  if (!advise) { advise = advisor(feed.items, feed.weeks); rowOf = new Map(feed.items.map(r => [r[0], r])); }
  const r = rowOf.get(p.plu);
  return r && !(r[4][store] > 0) ? advise(r, store) : null;
}
export const salesRows = () => (feed ? feed.items : []);
export const salesWeeks = () => (feed ? feed.weeks : 0);
export const salesWhen = () => (feed && feed.when ? `average of ${feed.when}` : `last ${salesWeeks() || 8} weeks`);
// 12 months of sales per store, by PLU (rows of js/sales.js). Empty without the file.
let year = new Map(), months = [];
export const yearOf = plu => year.get(plu);
export const salesMonths = () => months;
// The products list with the sales $ of 12 months.
export const yearRows = () => (year.size ? feed.items.map(r => [...r.slice(0, 5), (year.get(r[0]) || r)[5]]) : salesRows());
function loadGoods() {
  Promise.all([loadItems(), loadSales().catch(() => null)]).then(([d, y]) => { if (y) { months = y.months; year = new Map(y.rows.map(r => [r[0], r])); } if (d) useList(d); goodsState = d ? 'ready' : 'none'; })
    .catch(e => { console.error(e); goodsState = 'error'; }).then(goodsDone);
}

const JUGS = ['5772600109', '5772600119', '5772600129', '5772600139', '5772600159', '5772600209', '6232580083', '6232580084', '6592900203', '6592900250']; // every 4 L milk
let S = null;             // saved state
export const state = () => S;

export async function boot(onProgress) {
  const [library, planner] = await Promise.all([
    loadLibrary(),
    fetch('data/planner.json').then(r => r.json()),
  ]);
  onProgress && onProgress('Preparing photos…');
  const colors = {};
  planner.forEach(a => a.secs.forEach(s => s.shelves.forEach(sh => sh.blocks.forEach(b => colors[b.id] = b.color))));
  for (const { id, name, brand, w, h, photo } of library.filter(p => p.aisle)) {
    P[id] = { id, name, brand, w: +w || 10, h: +h || 20, cat: FROM_OLD[catOf(id, name)], src: photo || null, color: colors[id] || '#d9d2c5' };
    PIDS.push(id);
  }
  PIDS.sort((a, b) => +a.slice(1) - +b.slice(1));
  // warm the image decoder in the background so editors open without a hitch
  const own = PIDS.slice(); // not the products list, which is added later
  setTimeout(() => own.forEach(id => { if (P[id].src) { const im = new Image(); im.src = P[id].src; im.decode && im.decode().catch(() => {}); } }), 300);
  const saved = await loadState();
  S = saved || seed(planner);
  if (saved) fillHidden(S, seed(planner));
  const changed = migrate(S);
  S.stores.forEach(useKept);
  syncProducts();
  loadGoods();
  if (!saved || changed) saveState(S); // first run: store the starting layouts
  return S;
}

// What this person may not open is not sent by the database. An empty stand-in keeps the order of the six stores; it is never saved (canSave).
function fillHidden(s, fresh) {
  const off = fresh.stores.filter(x => !canStore(x.id) && !s.stores.some(y => y.id === x.id));
  if (off.length) s.stores = [...s.stores, ...off].sort((a, b) => a.id.localeCompare(b.id));
  if (!s.endcap && !can('endcap')) s.endcap = { ...fresh.endcap, items: [], shelves: fresh.endcap.shelves.map(() => []), shelves2: fresh.endcap.shelves.map(() => []) };
}

const emptyShelves = (n, h) => Array.from({ length: n }, () => ({ h, blocks: [] }));
const sec = (w, n, h) => ({ w, shelves: emptyShelves(n, h) });
const fromPlanner = s => ({ w: s.w, shelves: s.shelves.map(sh => ({ h: sh.h, blocks: sh.blocks.filter(b => P[b.id]).map(b => ({ id: b.id, f: b.f || 1 })) })) });

function seed(planner) {
  const aisle1 = planner.find(a => a.num === 'Aisle 1');
  const stores = STORE_SEED.map(([name, n], si) => ({
    id: 's' + (si + 1), name,
    aisles: Array.from({ length: n }, (_, i) => {
      const sides = {};
      for (const side of ['A', 'B']) {
        sides[side] = Array.from({ length: DIMS.aisleSections }, () => sec(DIMS.aisleSecW, DIMS.aisleShelves, DIMS.aisleShelfH));
        // Old layout: Aisle 1 from the earlier planner goes into section 1 of Aisle 1 in every store.
        if (i === 0 && aisle1) {
          const s = aisle1.secs.find(x => x.side === side);
          if (s) sides[side][0] = fromPlanner(s);
        }
      }
      return { num: i + 1, name: '', sides };
    }),
    cooler: { doors: Array.from({ length: DIMS.coolerDoors }, () => ({ zone: 'Chilled', ...sec(DIMS.doorW, DIMS.doorShelves, DIMS.doorShelfH) })) },
    multideck: { sides: { A: Array.from({ length: DIMS.mdSections }, () => sec(DIMS.mdSecW, 5, DIMS.mdShelfH)) } },
  }));
  // Endcap: items from the old "Photo check 1" endcap stand in for a sheet import until the sheet is connected.
  const pc = planner.find(a => a.num === 'Photo check 1');
  const items = [];
  const seen = new Set();
  pc && pc.secs[0].shelves.forEach(sh => sh.blocks.forEach(b => {
    if (P[b.id] && !seen.has(b.id) && items.length < 22) { seen.add(b.id); items.push(b.id); }
  }));
  const endcap = {
    title: 'Spring endcap', sign: 'Fresh picks this week', w: DIMS.endcapW, eye: DIMS.endcapEye.slice(),
    shelves: Array.from({ length: DIMS.endcapShelves }, () => []),
    sign2: 'More fresh picks', shelves2: Array.from({ length: DIMS.endcapShelves }, () => []),
    items: items.map((id, i) => ({ key: 'k' + id, id, name: P[id].name, brand: P[id].brand, adType: i % 3 === 1 ? 'Flyer + Endcap' : 'Endcap', f: 1, sample: true })),
    source: { label: 'Sample items (sheet not connected yet)', url: '', column: '' },
  };
  spreadItems(endcap, endcap.items.map(it => it.key));
  return { v: 6, stores, endcap, settings: {}, savedAt: null };
}

function migrate(s) {
  s.v = s.v || 1;
  let changed = false;
  // v2: swap the mockup sample names ("Store 1", "North") for the real stores, keeping any rename staff made.
  if (s.v < 2) {
    const SAMPLE_REGIONS = ['North', 'South', 'East', 'West', 'Central', 'Lakeside'];
    s.stores.forEach((st, i) => {
      const real = STORE_SEED[i];
      if (!real) return;
      if (/^Store \d+$/.test(st.name)) st.name = real[0];
    });
    s.v = 2;
    changed = true;
  }
  // v3: phone numbers are not shown in the app, so drop any that were saved.
  if (s.v < 3) {
    s.stores.forEach(st => { delete st.phone; });
    s.v = 3;
    changed = true;
  }
  // v4: a second endcap beside the first (they are set up at the same time).
  if (s.v < 4) {
    const ec = s.endcap;
    if (!ec.shelves2) ec.shelves2 = ec.shelves.map(() => []);
    if (!ec.sign2) ec.sign2 = 'More fresh picks';
    s.v = 4;
    changed = true;
  }
  // v5: settings doc (the private Google script that reads the Weekly Specials Form).
  if (s.v < 5) {
    s.settings = s.settings || {};
    s.v = 5;
    changed = true;
  }
  // v6: no store addresses on the site, so drop any that were saved.
  if (s.v < 6) {
    s.stores.forEach(st => { delete st.region; });
    s.v = 6;
    changed = true;
  }
  if (!s.settings) s.settings = {};
  // A sent endcap opened with the old Edit button: from now on it is a copy, so Save can't write over the sent one.
  if (s.endcap.sentMeta) { delete s.endcap.archId; delete s.endcap.sentMeta; changed = true; }
  // Every layout has the entrance at the bottom. One that is already right is left alone, so this needs no marker.
  s.stores.forEach(st => [st.planDraft, st.plan].forEach(p => { if (p && entranceDown(p)) changed = true; }));
  s.stores.forEach(st => { if (frozenUnits(st, widthOf)) changed = true; if (measureNotes(st)) changed = true; if (glassFreezers(st)) changed = true; if (produceCooler(st)) changed = true; if (islandsOff(st)) changed = true; if (openHeights(st)) changed = true; if (narrowCoolers(st)) changed = true; });
  // Sizes typed on endcap items belong to the product now, so planograms use them too. Done once: shared mode
  // always loads as v1, so the saved sizes themselves are the marker, not s.v.
  if (!s.settings.sizes) {
    s.settings.sizes = {};
    useSizes(s.settings.sizes);
    keepTypedSizes(s.endcap.items);
    changed = true;
  }
  // One time: a hand-typed size made one 4 L jug narrower than the others. They are all the same jug, so all use the one size
  // in data/goods.json. A size typed after this counts again.
  if (!s.settings.jugs) {
    JUGS.forEach(plu => { delete s.settings.sizes[plu]; });
    s.settings.jugs = changed = true;
  }
  return changed;
}

// Put the current product data (library + typed sizes) on every planogram and on the open endcap.
export function syncProducts() {
  useSizes(S.settings.sizes);
  applyToProducts(P);
  S.endcap.items.forEach(syncItem);
}

// Spread item keys across the shelves of both endcaps in order, filling each to ~90% at 1 facing.
export function spreadItems(ec, keys) {
  const byKey = Object.fromEntries(ec.items.map(i => [i.key, i]));
  const rows = ec.shelves.concat(ec.shelves2 || []);
  const n = rows.length;
  const per = Math.ceil(keys.length / n) || 1;
  keys.forEach((k, i) => {
    const r = Math.min(n - 1, Math.floor(i / per));
    if (byKey[k]) rows[r].push(k);
  });
}

export function itemW(it) { return (P[it.id] ? P[it.id].w : it.w) || 12; }
export function itemH(it) { return (P[it.id] ? P[it.id].h : it.h) || 20; }

// fill helpers
export const shelfUsed = sh => sh.blocks.reduce((t, b) => t + (P[b.id] ? P[b.id].w : 10) * b.f, 0);
export const shelfFill = (sh, w) => Math.round(100 * shelfUsed(sh) / w);
export function secsFill(secs) {
  let used = 0, cap = 0;
  secs.forEach(s => s.shelves.forEach(sh => { const w = wideOf(s, sh); used += Math.min(shelfUsed(sh), w); cap += w; }));
  return cap ? Math.round(100 * used / cap) : 0;
}
export const widthOf = id => (P[id] ? P[id].w : 10);
// One side of an aisle: its products may cross from section to section, so it is measured as a whole.
export const sideFill = secs => { const f = flowFill(secs, widthOf); return f.cap ? Math.round(100 * f.used / f.cap) : 0; };
export const aisleFill = a => fillAll([a.sides.A, a.sides.B]);
function fillAll(lists) {
  const f = lists.map(l => flowFill(l, widthOf)), cap = f.reduce((t, x) => t + x.cap, 0);
  return cap ? Math.round(100 * f.reduce((t, x) => t + x.used, 0) / cap) : 0;
}
export const fillColor = f => f >= 85 ? 'var(--green)' : f >= 40 ? 'var(--amber)' : 'var(--grey)';
export const fillHex = f => f >= 85 ? '#5b7f4c' : f >= 40 ? '#d39b3a' : '#d9d2c5';
export function storeFill(st) { return fillAll([...st.aisles.flatMap(a => [a.sides.A, a.sides.B]), ...st.cooler.doors.map(d => [d])]); }

export function persist() { S.stores.forEach(keepGoods); S.savedAt = new Date().toISOString(); return saveState(S); }
// The store with its products, shelves and layout from an older copy. Its name and the link to its photos stay as they are now.
export const withVersion = (now, old) => { const st = { ...structuredClone(old), id: now.id, name: now.name }; if (now.photos) st.photos = now.photos; return st; };
export const findStore = id => S.stores.find(s => s.id === id);
