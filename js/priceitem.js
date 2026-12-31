// Adding an item to the price list, and the filters on its column titles. No page, no saving.
import { ST, U } from './pricecalc.js';

// Where a store keeps its products. The number is what a price check knows a product by (idOf in supabase/functions/price-check).
const SHOP = {
  ss: ['realcanadiansuperstore.ca', /\/([^/]+)\/p\/(\w+)/, 2], wm: ['walmart.ca', /\/ip\/(?:([^/]+)\/)?(\d+)/, 2], tt: ['tntsupermarket.com', /\/eng\/(\d+)-(.*?)(?:\.html)?$/, 1],
  ps: ['pricesmartfoods.com', /\/product\/(.*?)-?id-(\d+)/, 2], so: ['saveonfoods.com', /\/product\/(.*?)-?id-(\d+)/, 2],
};
// A store's product page as { url, id, name }, the name as the address spells it. null when it is not a product page of that store.
export function readLink(k, text) {
  let u; try { u = new URL(text.trim()); } catch (e) { return null; }
  const [host, rx, at] = SHOP[k], r = rx.exec(u.pathname);
  if (!r || u.protocol !== 'https:' || u.hostname.replace(/^www\./, '') !== host) return null;
  let name = r[3 - at] || ''; try { name = decodeURIComponent(name); } catch (e) { /* as it is */ }
  return { url: u.origin + u.pathname, id: r[at], name: name.replace(/-+/g, ' ').trim() };
}

const number = t => { const v = String(t ?? '').trim().replace('$', ''); return v === '' ? null : /^\d*\.?\d+$/.test(v) && +v > 0 ? +v : NaN; };
// f: what was typed { plu, name, dept, organic, sold, size, unit, weight, ours, links: { ss… } }. Gives { item } or { error, field }.
export function newItem(f, have, by, at, day) {
  const no = (field, error) => ({ field, error }), plu = f.plu.trim().replace(/^0+/, ''), name = f.name.trim().replace(/\s+/g, ' ');
  if (!/^\d{1,14}$/.test(plu)) return no('plu', 'The PLU must be numbers only, like 4011.');
  if (have.has(plu)) return no('plu', `PLU ${plu} is already in the list: ${have.get(plu).name}.`);
  if (!name) return no('name', 'Type the name of the item.');
  if (!['Fruit', 'Vegetable'].includes(f.dept)) return no('dept', 'Choose fruit or vegetable.');
  if (!['lb', 'each', 'bunch', 'pack'].includes(f.sold)) return no('sold', 'Choose how LFM sells it.');
  const ours = number(f.ours), pack = f.sold === 'pack', size = pack ? number(f.size) : 1, one = pack ? null : number(f.weight);
  if (Number.isNaN(ours)) return no('ours', 'The LFM price must be a number like 2.49, or empty for no price.');
  if (Number.isNaN(size)) return no('size', 'The pack size must be a number like 450, or empty if it is not on the pack.');
  if (Number.isNaN(one)) return no('weight', 'The weight must be a number in lb like 0.25, or empty.');
  const unit = !pack ? f.sold : size ? f.unit : 'pack', kg = U[unit];
  if (!kg) return no('size', 'Choose the unit of the pack size.');
  const stores = {};
  for (const [k, n] of ST) {
    if (!f.links[k]?.trim()) continue;
    const l = readLink(k, f.links[k]);
    if (!l) return no(k, `This is not a ${n} product page. Open the product on the store's own website and copy the address${k === 'tt' ? ', in English' : ''}.`);
    stores[k] = { url: l.url, staffUrl: true, product: l.name.slice(0, 160) || null, price: null };
  }
  const basis = unit === 'lb' && !pack ? 'Per lb (sold loose)' : unit === 'each' ? 'Per 1 each' : unit === 'bunch' ? 'Per bunch' : unit === 'pack' ? 'Per pack (no weight on file)' : unit === 'ct' ? `Per ${size} ct` : `Per pack of ${size} ${unit}`;
  return { item: {
    plu, name: name.slice(0, 120), dept: f.dept, organic: !!f.organic, size: size || 1, unit, compareBy: basis + (f.organic ? ', organic only' : ''),
    estLb: kg[0] === 'w' && pack ? +(size * kg[1] / 453.592).toFixed(3) : one, ours, oursDate: ours == null ? null : day, added: day, stores, log: [{ f: 'item', added: true, by, at, via: 'hand' }],
  } };
}

// ---- filters on the column titles ----
// f: { q } for text, { min, max, has: 'yes' or 'no' } for a price or a gap, { any: [flags] } for the flag
export const isOn = f => !!f && !!(f.q?.trim() || f.min != null || f.max != null || f.has || f.any?.length);
export function fits(f, v) {
  if (!isOn(f)) return true;
  if (f.q?.trim()) return String(v).toLowerCase().includes(f.q.trim().toLowerCase());
  if (f.any?.length) return f.any.includes(v);
  if (f.has === 'no') return v == null;
  const cents = v == null ? null : Math.round(v * 100) / 100; // as the page shows it
  return cents != null && (f.min == null || cents >= f.min) && (f.max == null || cents <= f.max);
}
