// What 12 months of sales say to do with an item: for one store, or for all six added up. No DOM. All limits are GUESSes to adjust with use.
import { daysIn, monthName } from './sales.js';

const HOLIDAY = /egg ?nog|christmas|xmas|x-mas|holiday|advent|santa|gingerbread|candy cane|panettone|pandoro|stollen|hallow|snowm[ae]n|reindeer|yule|festive|pumpkin sp|peppermint|easter|valent|ramadan|moon ?cake|lunar|egg hunt/i;
const SKIP = /^(Uncategorized|Bottle Return|Bulk)?$/;
const sum = l => l.reduce((a, b) => a + b, 0), mid = l => l.slice().sort((a, b) => a - b)[Math.floor(l.length / 2)] || 0;
const n = v => (v < 1 ? 'less than 1' : Math.round(v).toLocaleString('en')), and = l => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0]);

// store: 0…5, or null for all stores. Returns { info, rows: [{ g, plu, name, cat, sub, u, sales, do, tone, why, st }] }, most important first.
export function adviceOf({ months, rows }, store, names) {
  const one = store != null, days = months.map(daysIn), L = months.length - 1, name = i => monthName(months[i]), cold = months.map(m => /-(10|11|12|01)$/.test(m)), warm = months.map(m => /-0[3-8]$/.test(m));
  const autumn = i => (+months[i].slice(5) + 4) % 12; // August first, so a season reads in order
  const week = (u, a, b = L + 1) => sum(u.slice(a, b)) / sum(days.slice(a, b)) * 7; // sold a week from month a up to month b
  const all = rows.filter(r => !SKIP.test(r[2])).map(r => {
    const u = one ? r[4][store] : months.map((_, i) => sum(r[4].map(s => s[i])));
    return { r, u, tot: sum(u), sales: one ? r[5][store] : sum(r[5]), now: week(u, L - 1), old: week(u, L - 7, L - 1), first: u.findIndex(v => v > 0), last: u.findLastIndex(v => v > 0) };
  }).filter(x => x.tot > 0);
  const total = sum(all.map(x => x.sales)), same = new Map(), cats = new Map(), out = [];
  all.forEach(x => {
    if (x.u[L] > 0) same.set(x.r[1].toLowerCase(), x.r[0]);
    const c = cats.get(x.r[2]) || cats.set(x.r[2], [0, 0]).get(x.r[2]); c[0] += x.old; c[1] += x.now;
  });
  const sells = (r, k = 2) => r[4].flatMap((s, i) => (sum(s.slice(-k)) > 0 ? [i] : []));
  const add = (g, x, say, tone, why, key, st = sells(x.r)) => out.push({ g, plu: x.r[0], name: x.r[1], cat: x.r[2], sub: x.r[3], u: x.u, sales: Math.round(x.sales), do: say, tone, why, st, key });
  const before = `${name(L - 7)} to ${name(L - 2)}`;
  all.forEach(x => {
    const { r, u, tot, now, old, first, last } = x, on = u.filter(v => v > 0).length, by = (from, to) => `${n(from)} a week from ${before}, now ${n(to)}`;
    if (tot >= 30 && now > 0 && sum(u.filter((_, i) => cold[i])) >= .9 * tot && sum(u.filter((_, i) => warm[i])) <= .05 * tot && first < 2)
      return add('season', x, 'Only for the season', 0, `Sells in ${and(u.flatMap((v, i) => (v >= .1 * tot ? [i] : [])).sort((a, b) => autumn(a) - autumn(b)).map(name))}. Free its shelf the rest of the year`, x.sales);
    if (tot >= 30 && !now && u[0] + u[1] >= .7 * tot && cold[0] && cold[L])
      return add('season', x, 'Missing this year?', 1, `Sold ${n(u[0] + u[1])} in ${name(0)} and ${name(1)}, none so far this season`, x.sales, r[4].flatMap((s, i) => (sum(s) > 0 ? [i] : [])));
    const xmas = HOLIDAY.test(r[1]);
    if (!now) {
      const pace = mid(u.filter(v => v > 0)) / 30 * 7, twin = same.get(r[1].toLowerCase()), else_ = one ? r[4].flatMap((s, i) => (i !== store && s[L] >= 4 ? [i] : [])) : [];
      const st = r[4].flatMap((s, i) => (sum(s) > 0 ? [i] : []));
      if (else_.length) return add('stop', x, 'Sells in other stores', 1, `${n(tot)} sold here, none since ${name(last)}. Still sells in ${and(else_.map(i => names[i]))}: ${n(sum(else_.map(i => r[4][i][L])))} in ${name(L)}`, x.sales + 1e7, else_);
      if (twin) return add('stop', x, 'New barcode', 1, `Now sold under PLU ${twin}`, x.sales, st);
      if (on >= 3 && pace >= 5 && !xmas) return add('stop', x, 'Find out why', 1, `Sold about ${n(pace)} a week. Last sale in ${name(last)}: out of stock, dropped, or a new barcode?`, x.sales + 1e7, st);
      return add('stop', x, 'Take out', 2, `${n(tot)} sold in 12 months, none since ${name(last)}`, x.sales, st);
    }
    if (xmas) return;
    if (on >= 6 && week(u, first) < (one ? .5 : 1) && u[L] <= (one ? 2 : 4)) {
      const sold = r[4].map(sum), top = sold.indexOf(Math.max(...sold)), part = sold[top] / sum(sold);
      return !one && part >= .6 && tot >= 20 && sells(r).length > 1 ? add('slow', x, `Keep in ${names[top]} only`, 1, `${n(tot)} sold in 12 months, all stores added up, ${Math.round(part * 100)}% of them in ${names[top]}`, sells(r).length * 1e3 - tot)
        : add('slow', x, 'Take out', 2, one ? `${n(tot)} sold here in 12 months` : `${n(tot)} sold in 12 months, all stores added up`, sells(r).length * 1e3 - tot);
    }
    // Up or down has to beat its category too, so a season that moves the whole category doesn't count.
    const [was, is] = cats.get(r[2]), drift = was ? is / was : 1, price = x.sales / tot;
    if (first <= L - 7 && old >= (one ? 3 : 10) && now <= .6 * old * Math.min(1, drift)) return add('down', x, ...(u[L] > 0 ? ['Less space', 2] : ['Check stock', 1]), `${Math.round((1 - now / old) * 100)}% less: ${by(old, now)}`, (old - now) * price);
    if (first <= L - 7 && now >= (one ? 3 : 10) && old >= (one ? 1 : 3) && now >= 1.5 * old * Math.max(1, drift)) {
      const top = u.indexOf(Math.max(...u)), promo = u[top] >= 2.2 * mid(u.slice(L - 5)) && Math.min(week(u, L - 1, L), week(u, L)) < 1.5 * old; // one high month, not two in a row
      add('up', x, ...(promo ? ['Wait, maybe a promo', 1] : ['More space', 0]), `${Math.round((now / old - 1) * 100)}% more: ${by(old, now)}${promo ? `. Most of it in ${name(top)}` : ''}`, (now - old) * price);
    }
  });
  let t = 0, no = 0;
  for (const x of all.slice().sort((a, b) => b.sales - a.sales)) {
    if (t >= total / 2) break;
    t += x.sales; no++;
    const st = sells(x.r), not = names.filter((_, i) => !st.includes(i)), gone = !(x.u[L] > 0);
    add('best', x, gone ? 'Check stock' : 'Eye level, never out', gone ? 1 : 0, `No. ${no} in sales${st.length && not.length ? `. Not sold in ${and(not)}` : ''}`, -no, st);
  }
  out.sort((a, b) => b.key - a.key);
  const share = g => sum(out.filter(r => r.g === g).map(r => r.sales)) / (total || 1);
  return { info: { total: all.length, best: no, stopShare: share('stop'), slowShare: share('slow') }, rows: out };
}
