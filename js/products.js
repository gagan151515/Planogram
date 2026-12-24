// One place for product data: data/library.json (name, photo, size), plus the sizes staff type on the site.
// Planograms and endcaps both read from here, so a change to a product shows on both.

let BY_PLU = {}, BY_ID = {};
let sizes = {}; // product key -> { w, h, was } typed by staff. was = the library's size at that moment.

export function setLibrary(list) {
  BY_PLU = {}; BY_ID = {};
  list.forEach(p => { BY_ID[p.id] = p; if (p.plu) BY_PLU[p.plu] = p; });
}
let loading = null;
export function loadLibrary() {
  loading = loading || fetch('data/library.json').then(r => r.json()).then(list => { setLibrary(list); return list; });
  return loading;
}
export function libFor(plu) {
  if (!plu) return null;
  return BY_PLU[plu] || BY_PLU[plu.slice(0, -1)] || Object.values(BY_PLU).find(p => p.plu.slice(0, -1) === plu) || null;
}
// The typed sizes live in the shared settings, so every store gets them.
export function useSizes(s) { sizes = s; }

const libOf = it => BY_ID[it.id] || libFor(it.plu);
const keyFor = it => { const lib = libOf(it); return lib ? lib.id : it.plu || ''; };
const turned = (a, b) => Math.abs(a.w - b.h) < 1 && Math.abs(a.h - b.w) < 1;
const dims = p => `${p.w}x${p.h}`;

// The size to use for a product: the newest real one, else the library's guess. null = nothing known.
function sizeFor(it) {
  const lib = libOf(it), own = sizes[keyFor(it)];
  if (own && !(lib && !lib.est && own.was !== dims(lib))) return { w: own.w, h: own.h, est: 0 };
  return lib && lib.w && lib.h ? { w: lib.w, h: lib.h, est: lib.est ? 3 : 0 } : null;
}

// Bring an endcap item up to date. Its name stays as written in the Weekly Specials Form.
export function syncItem(it) {
  if (it.kind === 'sign') return false;
  const before = JSON.stringify(it), lib = libOf(it), z = sizeFor(it);
  const was = lib && lib.was || {}; // an item already on an endcap keeps the size and photo it was planned with
  if (lib && lib.photo && !(it.lib && it.lib === was.photo)) it.lib = lib.photo;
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
export function saveSize(it, w, h) {
  it.w = w; it.h = h; delete it.est;
  const k = keyFor(it), lib = libOf(it);
  if (k) sizes[k] = { w, h, was: lib ? dims(lib) : '' };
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

// Bring the planogram products (P) up to date. `real` = the size is known, so the photo is drawn at exactly that size.
// `fit: false` in the library = the photo shows the pack from another side, so it keeps its own shape.
export function applyToProducts(P) {
  Object.values(P).forEach(p => { const z = sizeFor(p); if (z) { p.w = z.w; p.h = z.h; p.real = !z.est && libOf(p).fit !== false; } });
}
