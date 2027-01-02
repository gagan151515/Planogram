// The sums behind Sales reports (js/reports.js). No DOM. Sales rows: see js/sales.js.
import { daysIn } from './sales.js';
import { HIDE } from './goods.js';

const sum = l => l.reduce((a, b) => a + b, 0);

// Sales $ for each month in one store. The feed only holds the total of all months and of the last 2, so inside those two parts they are shared out by units.
export function moneyOf([, , , , units, year, two], s) {
  const u = units[s], k = u.length - 2, late = sum(u.slice(k)), early = sum(u.slice(0, k)), cut = late ? two[s] : 0, rest = Math.max(0, year[s] - cut);
  return u.map((v, i) => (i < k ? (early ? v * rest / early : 0) : late ? v * cut / late : 0));
}

// Every item with its units and sales $ in the last n months (c, cm) and in the n months before (p, pm). stores: which ones are added up.
export function figuresOf({ months, rows }, stores, n) {
  const L = months.length, part = (l, a, b) => sum(l.slice(a, b));
  return rows.filter(r => !HIDE.test(r[2])).map(r => {
    const u = months.map((_, i) => sum(stores.map(s => r[4][s][i]))), all = stores.map(s => moneyOf(r, s)), m = months.map((_, i) => sum(all.map(l => l[i])));
    return { r, u, m, c: part(u, L - n, L), p: part(u, L - 2 * n, L - n), cm: part(m, L - n, L), pm: part(m, L - 2 * n, L - n) };
  });
}
export const change = (now, was) => (was > 0 ? now / was - 1 : null); // null: nothing to compare with
export const weeksIn = (months, n) => sum(months.slice(-n).map(daysIn)) / 7;

// What one store sells of an item in so many weeks, at the pace of the last 2 months. Nothing sold in the last month: 0, it may be gone.
export const orderOf = (r, s, months, weeks) => (r[4][s].at(-1) > 0 ? Math.ceil(sum(r[4][s].slice(-2)) / weeksIn(months, 2) * weeks - 1e-9) : 0);

// Items that sell at least half of their year in 3 months in a row: { share, from (the first of the 3, 1…12), year }, or null. Limits are GUESSes.
// With one year of sales, new items and dropped items look the same as a season, so a peak at the start or end only counts when it sells outside it too.
export function seasonOf(u, months) {
  const L = u.length, year = sum(u);
  if (L !== 12 || year < 30) return null;
  const three = i => u[i] + u[(i + 1) % L] + u[(i + 2) % L];
  let at = 0;
  for (let i = 1; i < L; i++) if (three(i) > three(at)) at = i;
  const edge = at === 0 || at === L - 3, outside = u.filter((v, i) => v > 0 && (i - at + L) % L > 2).length;
  if (three(at) < year / 2 || (edge && outside < 6)) return null;
  return { share: three(at) / year, from: +months[at].slice(5), year };
}

// The top of a scale with four steps, just above the highest value.
export function scaleTop(v) {
  const p = 10 ** Math.floor(Math.log10(Math.max(v, 1) / 4));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(s => s * p * 4).find(t => t >= v);
}
// How busy each month was, 0 (the quietest) to 4, against the same store's own months.
export function heatOf(l) { const a = Math.min(...l), b = Math.max(...l); return l.map(v => (b > a ? Math.min(4, Math.floor((v - a) / (b - a) * 5)) : 0)); }
