// One place for product data: data/library.json (name, photo, size), plus the sizes staff type on the site.
// Planograms and endcaps both read from here, so a change to a product shows on both.

import { ownPhotos } from './listedit.js';

let BY_PLU = {}, BY_ID = {}, BY_SHORT = {}; // short: the PLU without its last (check) digit
let sizes = {}; // product key -> { w, h, d, was } typed by staff. was = the library's size at that moment.

export function setLibrary(list) {
  BY_PLU = {}; BY_ID = {}; BY_SHORT = {};
  list.forEach(p => { BY_ID[p.id] = p; if (p.plu) { BY_PLU[p.plu] = p; BY_SHORT[p.plu.slice(0, -1)] = BY_SHORT[p.plu.slice(0, -1)] || p; } });
}
// data/goods.json: size and photo of the items on the products list, by PLU: [width, height, depth, how, photo, source, photo from].
// photo: 1 = the flat front, for shelves, endcaps and the list, 2 = only in the list, 0 = none, in img/goods/. `photo from` = place in `photos`: where the picture came from.
// how: 'r' = the size of this pack, 'c' = the usual size of this kind of container, 'e' = worked out from the photo and the pack size.
let facts = { items: {}, sources: [] };
export function setFacts(f) { facts = f; }
export function factsOf(plu) {
  const r = facts.items[plu], own = ownPhotos[plu];
  if (own) return { ...(r ? { w: r[0], h: r[1], d: r[2], how: r[3], source: facts.sources[r[5]] || null } : {}), photo: own, front: true, by: null };
  return r ? { w: r[0], h: r[1], d: r[2], how: r[3], photo: r[4] ? `img/goods/${plu}.webp` : null, front: r[4] === 1, source: facts.sources[r[5]] || null, by: r[4] && facts.photos && facts.photos[r[6]] || null } : null;
}
let loading = null;
export function loadLibrary() {
  loading = loading || Promise.all([fetch('data/library.json').then(r => r.json()), fetch('data/goods.json').then(r => r.json())]).then(([list, f]) => { setLibrary(list); setFacts(f); return list; });
  return loading;
}
export function libFor(plu) {
  if (!plu) return null;
  return BY_PLU[plu] || BY_PLU[plu.slice(0, -1)] || BY_SHORT[plu] || null;
}
// The typed sizes live in the shared settings, so every store gets them.
export function useSizes(s) { sizes = s; }

const libOf = it => BY_ID[it.id] || libFor(it.plu);
const keyFor = it => { const lib = libOf(it); return lib ? lib.id : it.plu || ''; };
const turned = (a, b) => Math.abs(a.w - b.h) < 1 && Math.abs(a.h - b.w) < 1;
const dims = p => `${p.w}x${p.h}`;

export const typedSize = it => { const z = sizes[keyFor(it)]; return z ? { w: z.w, h: z.h, d: z.d } : null; };

// The size to use for a product: the newest real one, else the library's guess. null = nothing known.
function sizeFor(it) {
  const lib = libOf(it), own = sizes[keyFor(it)];
  if (own && !(lib && !lib.est && own.was !== dims(lib))) return { w: own.w, h: own.h, d: own.d, est: 0 };
  return lib && lib.w && lib.h ? { w: lib.w, h: lib.h, est: lib.est ? 3 : 0 } : null;
}

// Bring an endcap item up to date. Its name stays as written in the Weekly Specials Form.
export function syncItem(it) {
  if (it.kind === 'sign') return false;
  const before = JSON.stringify(it), lib = libOf(it), z = sizeFor(it);
  const was = lib && lib.was || {}; // an item already on an endcap keeps the size and photo it was planned with
  if (lib && lib.photo && !(it.lib && it.lib === was.photo)) it.lib = lib.photo;
  if (!lib) { // not in the library: the checked front photo from data/goods.json
    const f = factsOf(it.plu), mine = /^img\/goods\//;
    if (f && f.front && (!it.lib || mine.test(it.lib))) it.lib = f.photo;
    else if (mine.test(it.lib || '')) it.lib = '';
    if (!z && f && f.w && it.est) { it.w = f.w; it.h = f.h; it.est = 3; }
  }
  if (z && !(z.est && it.w === was.w && it.h === was.h) && !(z.est && it.w && it.h && !it.est)) { // a guess never replaces a real size
    it.w = z.w; it.h = z.h;
    if (z.est) it.est = z.est; else delete it.est;
  }
  return JSON.stringify(it) !== before;
}

// A sent endcap from before a product was corrected (`was` in the library) is shown with the size and photo it was sent with.
// Items from the Weekly Specials Form carry their own; the ones that only point at a product get them here.
const CORRECTED = '2026-12-24T19:30:00Z';
export function asSent(ec, sentAt) {
  if (sentAt && Date.parse(sentAt) < Date.parse(CORRECTED)) ec.items.forEach(it => {
    const p = it.id && BY_ID[it.id];
    if (p && p.was) Object.assign(it, { id: null, plu: it.plu || p.plu, w: p.was.w, h: p.was.h, lib: p.was.photo });
  });
  return ec;
}

// Staff typed a real size on an item: use it for that product everywhere.
export function saveSize(it, w, h, d) {
  it.w = w; it.h = h; delete it.est;
  const k = keyFor(it), lib = libOf(it), deep = d || (sizes[k] && sizes[k].d);
  if (k) sizes[k] = { w, h, ...(deep ? { d: deep } : {}), was: lib ? dims(lib) : '' };
}

// Once, for endcaps saved before sizes were shared: a real size that differs from the library was typed by hand.
export function keepTypedSizes(items) {
  items.forEach(it => {
    if (it.kind === 'sign' || it.est || !it.w || !it.h) return;
    const lib = libOf(it);
    if (lib && (dims(lib) === dims(it) || turned(lib, it))) return; // same, or only turned since
    saveSize(it, it.w, it.h);
  });
}

// Bring the planogram products (P) up to date.
export function applyToProducts(P) {
  Object.values(P).forEach(p => { const z = sizeFor(p); if (z) { p.w = z.w; p.h = z.h; if (z.d) p.d = z.d; p.est = !!z.est; } });
}
