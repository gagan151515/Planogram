// The Weekly Specials Form: reading its End Cap rows, with Google sign-in (js/google.js), through the private
// Google script (apps-script/EndcapFeed.gs), or from rows copied out of the sheet and pasted. The sheet stays restricted.

import { syncItem } from './products.js';
import { localDay } from './util.js';

export const isEndcap = ad => /end\s*-?\s*cap/i.test(ad || '');

// "0058449870234" -> "58449870234". Some cells hold two PLUs ("62784300186/\n62784300187").
export const pluKey = s => String(s || '').split(/[\/\n,;]+/).map(x => x.replace(/\D/g, '').replace(/^0+/, '')).find(Boolean) || '';

// Pasted rows: find the form's columns by their header names (letters as a fallback: C, D, E, F, N, O, P, Q, AE).
export function rowsFromPaste(table) {
  if (!table.length) return [];
  // the header row, also when rows above it were copied too
  const names = r => r.map(h => String(h).replace(/\s+/g, ' ').trim().toLowerCase()), at = table.slice(0, 10).findIndex(r => names(r).some(h => /^main theme|^store plu|^ad special/.test(h)));
  const head = names(table[Math.max(0, at)]), hasHead = at >= 0;
  const col = (re, letter) => { const i = hasHead ? head.findIndex(h => re.test(h)) : -1; return i >= 0 ? i : letter; };
  const C = {
    theme: col(/^main theme/, 2), sub: col(/^sub theme/, 3), start: col(/^promo start/, 4), end: col(/^promo end/, 5),
    plu: col(/store plu|^plu/, 13), brand: col(/^brand/, 14), desc: col(/item description|description/, 15),
    size: col(/^size/, 16), ad: col(/ad special application|ad.?type/, 30),
  };
  return table.slice(at + 1).map(r => ({
    theme: r[C.theme] || '', sub: r[C.sub] || '', start: r[C.start] || '', end: r[C.end] || '',
    plu: r[C.plu] || '', brand: r[C.brand] || '', desc: r[C.desc] || '', size: r[C.size] || '', ad: r[C.ad] || '',
  })).filter(r => isEndcap(r.ad) && (r.desc || r.plu));
}

// Private Google script. Returns { rows: [{ theme, sub, start, end, plu, brand, desc, size, ad, img, lbDesc, lbSize }] }
// Where the rows come from: the Google script that sends them to the site's database about a minute after the form changes
// (no settings needed), Google sign-in, or a Google script web app (address and key).
export let feedInfo = null; // { at } of the last rows the Google script sent
export async function fetchFeed(api) {
  if (!api) {
    const { getFeedDoc } = await import('./storage.js');
    const doc = await getFeedDoc();
    if (!doc) throw new Error('the sheet is not connected yet');
    feedInfo = { at: doc.at || doc.saved };
    return (doc.rows || []).filter(r => isEndcap(r.ad));
  }
  if (api.mode === 'google') { const { googleFeed } = await import('./google.js'); return (await googleFeed()).filter(r => isEndcap(r.ad)); }
  if (!api || !api.url) throw new Error('the sheet is not connected yet');
  const u = new URL(api.url);
  u.searchParams.set('key', api.key || '');
  u.searchParams.set('action', 'endcap');
  let r;
  try { r = await fetch(u, { redirect: 'follow' }); }
  catch (e) { throw new Error('Google asked for a sign-in, so the site could not read it. In the script: Deploy → Manage deployments → edit → "Who has access" must be "Anyone" (not "Anyone within sft26.com"), then Deploy'); }
  if (!r.ok) throw new Error('the Google script answered ' + r.status);
  const t = await r.text();
  let j;
  try { j = JSON.parse(t); } catch (e) { throw new Error('the Google script did not answer with data. Check it is deployed for "Anyone"'); }
  if (j.error) throw new Error(j.error);
  return j.rows.filter(r => isEndcap(r.ad));
}

// One theme = one endcap pair. Grouped by Main Theme; the promo dates come from its rows.
// Dates in the form can come as 2027-01-04 or 1/4/2027: always work with 2027-01-04.
export function isoDate(v) {
  const s = String(v || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`; }
  const t = Date.parse(s);
  return isNaN(t) ? '' : localDay(new Date(t));
}
export const themeId = t => t.name + '|' + String(t.start || '').slice(0, 4);
export function themesOf(rows) {
  const m = new Map();
  rows.forEach(r0 => {
    const r = { ...r0, start: isoDate(r0.start), end: isoDate(r0.end) };
    const name = (r.theme || 'No theme').trim();
    // the same theme name comes back each year (Mother's Day 2025, 2026): keep the years apart
    const k = name + '|' + String(r.start || '').slice(0, 4);
    if (!m.has(k)) m.set(k, { name, start: r.start, end: r.end, rows: [] });
    const t = m.get(k);
    if (r.start && (!t.start || r.start < t.start)) t.start = r.start;
    if (r.end && (!t.end || r.end > t.end)) t.end = r.end;
    t.rows.push(r);
  });
  // soonest promo first
  return [...m.values()].map(t => ({ ...t, rows: dedupe(t.rows) })).sort((a, b) => (a.start || '9').localeCompare(b.start || '9'));
}

// The same PLU can be listed twice (once per vendor or store group): keep one, with every vendor's name.
function dedupe(rows) {
  const seen = new Map();
  rows.forEach(r => {
    const k = keyOf(r), had = seen.get(k), v = title(r.vendor);
    if (!had) seen.set(k, { ...r, vendor: v });
    else if (v && !had.vendor.split(' / ').includes(v)) had.vendor = had.vendor ? `${had.vendor} / ${v}` : v;
  });
  return [...seen.values()];
}
// Vendor names by item key, for the list the stores get. The endcap's own promo wins over other promos with the same item.
export function vendorsOf(rows, id) {
  const all = themesOf(rows);
  return Object.fromEntries([...all, ...all.filter(t => themeId(t) === id)].flatMap(t => t.rows.filter(r => r.vendor).map(r => [keyOf(r), r.vendor])));
}
export const keyOf = r => 'p' + (pluKey(r.plu) || String(r.brand + ' ' + r.desc).toLowerCase().replace(/\W+/g, '-'));

const title = s => String(s || '').trim().replace(/\s+/g, ' ');
// Item for the endcap from a form row. 1 facing; size is estimated until the photo arrives.
export function itemFromRow(r) {
  const brand = title(r.brand), desc = title(r.desc);
  const name = desc.toLowerCase().startsWith(brand.toLowerCase()) || !brand ? desc : `${brand} ${desc}`;
  const it = { key: keyOf(r), id: null, plu: pluKey(r.plu), name, brand, size: title(r.size), sub: title(r.sub), adType: r.ad, img: r.img || '', lib: '', f: 1, ...estimateDims(r.size, null), est: 1 };
  syncItem(it); // real size and photo, when the product library has them
  return it;
}
export const feedRow = r => ({ plu: pluKey(r.plu), brand: title(r.brand), desc: title(r.desc), size: title(r.size), sub: title(r.sub), ad: r.ad, img: r.img || '' });

// Rough shelf size (cm) from the pack size and the photo's shape. Staff can correct it on the item.
export function estimateDims(size, aspect) {
  const m = String(size || '').toLowerCase().replace(',', '.').match(/([\d.]+)\s*(kg|g|ml|l|lb|oz)\b/);
  let v = null;
  if (m) {
    const n = +m[1], u = m[2];
    v = u === 'kg' ? n * 2500 : u === 'g' ? n * 2.5 : u === 'l' ? n * 1100 : u === 'ml' ? n * 1.1 : u === 'lb' ? n * 1130 : n * 70;
  }
  const liquid = m && /^(ml|l)$/.test(m[2]);
  const a = aspect || (liquid ? 2.3 : 1.35);
  if (!v) return { w: 12, h: Math.round(Math.min(30, 12 * a)) };
  // bottles ~ cylinders, everything else a box half as deep as it is wide
  const w = Math.cbrt(v / ((liquid ? .785 : .5) * a));
  const cw = Math.max(4, Math.min(32, w));
  return { w: +cw.toFixed(1), h: +Math.max(4, Math.min(40, cw * a)).toFixed(1) };
}

// Differences between what the endcap was built from and the form now.
export function diffFeed(old, rows) {
  const now = Object.fromEntries(rows.map(r => [keyOf(r), feedRow(r)]));
  const out = [];
  for (const [k, r] of Object.entries(now)) {
    const o = old[k];
    if (!o) out.push({ kind: 'new', key: k, row: r });
    else if (o.desc !== r.desc || o.size !== r.size || o.brand !== r.brand) out.push({ kind: 'changed', key: k, row: r, old: o });
  }
  for (const [k, o] of Object.entries(old)) if (!now[k]) out.push({ kind: 'gone', key: k, row: o });
  return out;
}
