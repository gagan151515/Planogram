// Should a store that doesn't carry an item list it? Worked out from the last weeks of sales, no DOM.
// Item row: [plu, description, category, subcategory, units per store, sales $ per store, units in all stores lately].
//
// What the item would sell in a store = its share of the subcategory where it is carried × what this store sells in that subcategory.
// That is then compared with what the store already sells next to it. All the limits below are GUESSes to adjust with use.
const CAT = 2, SUB = 3, UNITS = 4, SALES = 5, RECENT = 6;
export const YES = 'List it', MAYBE = 'Maybe', NO = "Don't list";
const LIST_UNITS = 2;   // a week: enough to turn over a case before it goes stale
const SKIP_UNITS = 1;   // a week: slower than this only takes up space
const FEW = 4;          // fewer items than this in a subcategory: compare with the whole category
export const SEASONAL = /egg ?nog|christmas|xmas|holiday|advent|gingerbread|panettone|pandoro|stollen|halloween|festive|pfeffern/i;
const NOT_GOODS = /^(Uncategorized|Bottle Return)$|^$/;

const at = (list, q) => list[Math.min(list.length - 1, Math.floor(q * list.length))];

// Rows that are the same product under another PLU: the same full name with its pack size. (Short till names repeat for different items.)
export function twinsOf(rows) {
  const by = new Map(), key = r => r[1].toLowerCase();
  rows.forEach(r => { if (/\([^()]*\)\s*$/.test(r[1])) by.set(key(r), [...(by.get(key(r)) || []), r]); });
  return r => (by.get(key(r)) || []).filter(x => x !== r);
}

export function advisor(rows, weeks) {
  const twins = twinsOf(rows);
  const shelf = new Map(); // "store|sub" and "store|category" -> sales $ of each item sold there
  const groups = r => [r[CAT] + '|' + r[SUB], r[CAT]];
  rows.forEach(r => r[UNITS].forEach((u, i) => {
    if (u >= 1) groups(r).forEach(g => { const k = i + '|' + g; if (!shelf.has(k)) shelf.set(k, []); shelf.get(k).push(r[SALES][i]); });
  }));
  const total = {};
  shelf.forEach((l, k) => { l.sort((a, b) => a - b); total[k] = l.reduce((a, b) => a + b, 0); });

  // For one item in one store that doesn't carry it: { say, why, units (expected a week), money (expected $ a week) }
  return function advise(r, i) {
    if (NOT_GOODS.test(r[CAT])) return { say: NO, why: 'Not a regular product', units: 0, money: 0 };
    const twin = twins(r).find(x => x[UNITS][i] > 0);
    if (twin) return { say: NO, why: `Already sold under PLU ${twin[0]}`, units: 0, money: 0 };
    const [sub, cat] = groups(r);
    const has = r[UNITS].map((u, k) => (u > 0 ? k : -1)).filter(k => k >= 0);
    const units = has.reduce((t, k) => t + r[UNITS][k], 0), sales = has.reduce((t, k) => t + r[SALES][k], 0);
    const here = total[i + '|' + sub] || 0;
    const share = sales / (has.reduce((t, k) => t + total[k + '|' + sub], 0) || 1);
    const price = sales / units, each = units / has.length / weeks, best = Math.max(...has.map(k => r[UNITS][k])) / weeks;
    const sell = price ? Math.min(best, share * here / weeks / price) : 0, money = sell * price; // never more than the best store sells
    const out = (say, why) => ({ say, why, units: sell, money });
    const pace = `sells ${rate(each)} a week ${has.length === 1 ? 'in the 1 store that has it' : `on average in the ${has.length} stores that have it`}`;
    if (SEASONAL.test(r[1])) return out(NO, 'Seasonal, look at it again next season');
    if (units < 1) return out(MAYBE, 'New item, no sales yet');
    if (!r[RECENT]) return out(NO, 'No sales in any store lately');
    if (!here) return out(NO, `This store sells no ${r[SUB]}`);
    const near = shelf.get(i + '|' + sub), peers = near.length >= FEW ? near : shelf.get(i + '|' + cat);
    const mid = at(peers, .5) / weeks, low = at(peers, .25) / weeks;
    if (sell < SKIP_UNITS || (sell < LIST_UNITS && money < low)) return out(NO, `Slow: ${pace}`);
    if (sell >= LIST_UNITS && money >= mid && has.length > 1) return out(YES, `${cap(pace)}, about ${rate(sell)} expected here`);
    if (sell >= LIST_UNITS && money >= mid) return out(MAYBE, `Good seller, but only proven in 1 store (${rate(each)} a week)`);
    return out(MAYBE, `${cap(pace)}, but most other items in ${near.length >= FEW ? r[SUB] : r[CAT]} do better here`);
  };
}
const rate = n => (n < 1 ? 'less than 1' : String(Math.round(n)));
const cap = t => t[0].toUpperCase() + t.slice(1);
