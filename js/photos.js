import { factsOf } from './products.js';
// Product photos for items that came from the form.
// 1. The LBoss file's image link (column V), fetched through the private Google script, because the
//    image server is plain http and the website is https.
// 2. If there is none, Open Food Facts by barcode (a free product photo database). Not for items in data/goods.json:
//    those photos were already checked, and one that isn't a clean front stays off the endcap.
// Photos are shrunk and kept in this browser (IndexedDB), so each one is fetched once per computer.

const mem = new Map();      // plu -> object URL, or '' when nothing was found
const waiting = new Set();
let db = null;

function open() {
  if (db) return db;
  db = new Promise(res => {
    try {
      const r = indexedDB.open('planogram-photos', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('p');
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch (e) { res(null); }
  });
  return db;
}
async function idb(mode, fn) {
  const d = await open();
  if (!d) return null;
  return new Promise(res => {
    const tx = d.transaction('p', mode), st = tx.objectStore('p');
    const q = fn(st);
    tx.oncomplete = () => res(q && q.result);
    tx.onerror = () => res(null);
  });
}

export const photoOf = it => (it && it.lib) || (it && it.plu && mem.get(it.plu)) || null;
export const photoAspect = new Map(); // plu -> height / width of the photo's product

// Load photos for these items; calls onReady() when any new one is in.
export async function ensurePhotos(items, api, onReady) {
  const need = items.filter(it => it.plu && !it.lib && !mem.has(it.plu) && !waiting.has(it.plu));
  if (!need.length) return;
  need.forEach(it => waiting.add(it.plu));
  // 1. this browser's copy
  const miss = [];
  await Promise.all(need.map(async it => {
    if (factsOf(it.plu) && !(it.img && api && api.url)) { mem.set(it.plu, ''); return; } // an old copy may be an unchecked Open Food Facts photo
    const rec = await idb('readonly', st => st.get(it.plu));
    if (rec && rec.blob) { setPhoto(it.plu, rec.blob, rec.aspect); } else if (rec && rec.none && Date.now() - rec.at < 7 * 864e5) { mem.set(it.plu, ''); } else miss.push(it);
  }));
  if (need.length > miss.length) onReady();
  // 2. LBoss through the Google script, 6 at a time
  const viaScript = miss.filter(it => it.img && api && api.url);
  for (let i = 0; i < viaScript.length; i += 6) {
    const batch = viaScript.slice(i, i + 6);
    try {
      const u = new URL(api.url);
      u.searchParams.set('key', api.key || ''); u.searchParams.set('action', 'img'); u.searchParams.set('u', batch.map(it => it.img).join('|'));
      const j = await (await fetch(u)).json();
      await Promise.all(batch.map(async it => { const d = j.imgs && j.imgs[it.img]; if (d) await store(it.plu, fromDataUrl(d)); }));
      onReady();
    } catch (e) { console.warn('photos', e); }
  }
  // 3. Open Food Facts
  const rest = miss.filter(it => !mem.get(it.plu));
  await Promise.all(rest.map(async it => {
    const blob = factsOf(it.plu) ? null : await openFoodFacts(it.plu);
    if (blob) await store(it.plu, blob);
    else { mem.set(it.plu, ''); idb('readwrite', st => st.put({ none: true, at: Date.now() }, it.plu)); }
  }));
  rest.length && onReady();
  need.forEach(it => waiting.delete(it.plu));
}

function fromDataUrl(u) {
  const [head, b64] = u.split(',');
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: (head.match(/data:([^;]+)/) || [])[1] || 'image/png' });
}

async function openFoodFacts(plu) {
  const tries = [...new Set([plu, plu.padStart(12, '0'), plu.padStart(13, '0')])];
  for (const code of tries) {
    try {
      const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=image_front_url`);
      if (!r.ok) continue;
      const j = await r.json();
      const src = j.product && j.product.image_front_url;
      if (src) { const b = await fetch(src); if (b.ok) return b.blob(); }
    } catch (e) { /* try the next form of the code */ }
  }
  return null;
}

// Trim white edges and shrink to 320 px tall, so shelves stay light and the product touches its neighbours.
async function store(plu, blob) {
  let out = blob, aspect = null;
  try {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0);
    const box = trim(g, c.width, c.height);
    aspect = box.h / box.w;
    const s = Math.min(1, 320 / box.h);
    const o = document.createElement('canvas');
    o.width = Math.max(1, Math.round(box.w * s)); o.height = Math.max(1, Math.round(box.h * s));
    o.getContext('2d').drawImage(c, box.x, box.y, box.w, box.h, 0, 0, o.width, o.height);
    out = await new Promise(res => o.toBlob(b => res(b || blob), 'image/webp', .85));
  } catch (e) { /* keep the original */ }
  await idb('readwrite', st => st.put({ blob: out, aspect, at: Date.now() }, plu));
  setPhoto(plu, out, aspect);
}
function setPhoto(plu, blob, aspect) {
  mem.set(plu, URL.createObjectURL(blob));
  if (aspect) photoAspect.set(plu, aspect);
}
function trim(g, w, h) {
  const d = g.getImageData(0, 0, w, h).data;
  const bg = (x, y) => { const i = (y * w + x) * 4; return d[i + 3] < 20 || (d[i] > 240 && d[i + 1] > 240 && d[i + 2] > 240); };
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  const step = Math.max(1, Math.floor(Math.max(w, h) / 600));
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (!bg(x, y)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return { x: 0, y: 0, w, h };
  return { x: x0, y: y0, w: Math.min(w - x0, x1 - x0 + step), h: Math.min(h - y0, y1 - y0 + step) };
}
