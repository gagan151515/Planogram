// The sales: every item, for each store, by month. One file for the whole site (Products, Sales advice, Shelves by sales, the right-click card).
// It comes from the monthly sales sheet: a Google script sends it (apps-script/SalesPush.gs). Until then the copy locked in layouts/photos/sales1 is used. Sales figures: never commit them unlocked.
// { months: ['2025-12', …, '2026-11'], rows: [[plu, name, category, subcategory, [units a month] per store, sales $ of all months per store, sales $ of the last 2 months per store]] }
import { remote, feed, loadItems as dailyItems } from './storage.js';
import { ownCode, photoBytes } from './sitepics.js';
import { seesSales } from './access.js';

export const daysIn = m => new Date(+m.slice(0, 4), +m.slice(5), 0).getDate();
export const monthName = (m, month = 'long') => new Date(+m.slice(0, 4), m.slice(5) - 1).toLocaleDateString('en', { month });

let file = null, list = null;
export const loadSales = () => file = file || fetchSales().catch(e => { file = null; throw e; });
const unzip = bytes => new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
async function fetchSales() {
  if (!seesSales()) return null;
  if (!remote) { const r = await fetch('data/sales.json'); return r.ok ? r.json() : null; } // only for trying it locally
  const sent = await feed('sales').catch(e => { console.error(e); });
  if (sent) return { ...sent, rows: await unzip(Uint8Array.from(atob(sent.rows[0]), c => c.charCodeAt(0))) }; // the script sends the rows zipped
  const code = await ownCode('sales1');
  return code ? unzip(await photoBytes(code, 'monthly')) : null;
}
// The products list as js/suggest.js reads it, from the last 2 months: what sold in them is what a store carries.
export function itemsOf({ months, rows }) {
  const two = months.slice(-2), sum = (l, a) => l.reduce((t, v) => t + v, a || 0);
  return { weeks: sum(two.map(daysIn)) / 7, when: two.map(m => monthName(m)).join(' and '),
    items: rows.map(([plu, name, cat, sub, u, , two$]) => [plu, name, cat, sub, u.map(m => sum(m.slice(-2))), two$, sum(u.map(m => m.at(-1)))]).filter(r => r[4].some(v => v > 0)) };
}
// Without the file or its key: the list the Google script sends every morning.
export const loadItems = () => list = list || loadSales().catch(e => { console.error(e); }).then(s => s ? itemsOf(s) : dailyItems()).catch(e => { list = null; throw e; });
