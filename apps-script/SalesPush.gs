/**
 * Sends the monthly sales (each item, each store, the last 12 months) from the monthly sales file to the Planogram website,
 * and keeps a "Subcategories" tab in that file.
 *
 * Runs under YOUR Google account, so the files stay restricted. It sends units and sales $, never costs or profits.
 * On the site only signed-in staff can read it.
 *
 * Set up once:
 *  1. In Supabase → SQL Editor, run supabase/sales-feed.sql.
 *  2. Open the Google script project that already holds EndcapPush.gs and Products. Press + next to Files → Script,
 *     name it Sales, and paste this whole file over the sample code. Save. (It uses the other two files.)
 *  3. At the top pick the function "setupSales" and click Run. It takes a few minutes.
 * After that it looks at the file every morning and sends it when somebody changed it. Run "pushSales" to send straight away.
 * If you ever run "setup" in the first file again, run "setupSales" again too, because "setup" clears all timers.
 *
 * The Subcategories tab: this script adds new items at the bottom and fills empty subcategories (from the weekly report).
 * Type over any subcategory to correct it, the script keeps what you typed. No other tab is ever changed.
 */
const MONTHLY_ID = 'PASTE_MONTHLY_SALES_FILE_ID';
const MONTHLY_TAB = 'All Months Data';
const SUBS_TAB = 'Subcategories';

function setupSales() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'dailySales').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('dailySales').timeBased().everyDays(1).atHour(7).create();
  pushSales();
}

function dailySales() {
  const edited = String(DriveApp.getFileById(MONTHLY_ID).getLastUpdated().getTime());
  if (PropertiesService.getScriptProperties().getProperty('salesEdited') !== edited) pushSales();
}

function pushSales() {
  const edited = () => String(DriveApp.getFileById(MONTHLY_ID).getLastUpdated().getTime()), before = edited();
  const book = SpreadsheetApp.openById(MONTHLY_ID), feed = salesFeed(book);
  const wrote = addSubcategories(book, feed.rows);
  // Zipped into one text: as plain numbers the database is too slow to save it (it stops after a few seconds).
  const zip = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(feed.rows), 'application/json')).getBytes());
  rpc('push_sales_feed', { p_feed: { at: new Date().toISOString(), months: feed.months, rows: [zip] } });
  SpreadsheetApp.flush();
  PropertiesService.getScriptProperties().setProperty('salesEdited', wrote ? edited() : before);
  Logger.log('Sent ' + feed.rows.length + ' items, ' + feed.months[0] + ' to ' + feed.months[11] + ', to the Planogram site. '
    + feed.rows.filter(r => !r[3]).length + ' have no subcategory yet.');
}

const salesNum = v => (typeof v === 'number' ? v : Number(String(v).replace(/[,\s$%]/g, '')) || 0);
const salesTidy = v => String(v).replace(/\s+/g, ' ').trim();
const salesCategory = v => { const c = salesTidy(salesTidy(v).replace(/\s*\(\d{3}###\)/g, '')); return c === 'BAKED GOODS' ? 'Baked Goods' : c; };

// { months, rows } as js/sales.js on the site reads it. Stops, and sends nothing, when a month is missing or looks half filled.
function salesFeed(book) {
  const tab = book.getSheetByName(MONTHLY_TAB), last = tab.getLastRow(), wide = tab.getLastColumn();
  const head = tab.getRange(1, 1, 1, wide).getValues()[0].map(h => String(h).trim().toLowerCase());
  const [PLU, SHORT, QTY, SALES, STORE, MONTH, YEAR, NAME, CAT] = ['#', 'description', 'qty', 'amount', 'store', 'month', 'year', 'full description', 'category description'].map(h => {
    if (head.indexOf(h) < 0) throw new Error('The column "' + h + '" is missing in ' + MONTHLY_TAB + '. Nothing was sent.');
    return head.indexOf(h);
  });
  const items = {}, totals = {}, STEP = 30000; // totals[month] = sales $ per store
  for (let at = 2; at <= last; at += STEP) {
    tab.getRange(at, 1, Math.min(STEP, last - at + 1), wide).getValues().forEach(r => {
      const plu = String(r[PLU]).trim().replace(/^0+/, ''), store = salesTidy(r[STORE]).toLowerCase();
      if (!/^\d+$/.test(plu) || !store) return;
      const i = REPORT_STORES.indexOf(store), m = salesNum(r[YEAR]) + '-' + ('0' + salesNum(r[MONTH])).slice(-2);
      if (i < 0) throw new Error('Unknown store "' + r[STORE] + '" in ' + MONTHLY_TAB + '. Nothing was sent.');
      if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(m)) throw new Error('No good month and year for PLU ' + plu + ' in ' + MONTHLY_TAB + '. Nothing was sent.');
      (totals[m] = totals[m] || [0, 0, 0, 0, 0, 0])[i] += salesNum(r[SALES]);
      if (plu === '1') return; // bottle returns
      const it = items[plu] || (items[plu] = { m: '', by: {} });
      if (m >= it.m) { it.m = m; it.name = salesTidy(r[NAME] || r[SHORT]); it.cat = salesCategory(r[CAT]); }
      const b = it.by[m] || (it.by[m] = { u: [0, 0, 0, 0, 0, 0], a: [0, 0, 0, 0, 0, 0] });
      b.u[i] += salesNum(r[QTY]); b.a[i] += salesNum(r[SALES]);
    });
  }
  const months = Object.keys(totals).sort().slice(-12), at = m => m.slice(0, 4) * 12 + +m.slice(5);
  if (months.length < 12 || at(months[11]) - at(months[0]) !== 11) throw new Error('A month is missing in ' + MONTHLY_TAB + '. Nothing was sent.');
  REPORT_STORES.forEach((s, i) => {
    const t = months.map(m => totals[m][i]), mid = t.slice().sort((a, b) => a - b)[6], low = t.findIndex(v => v <= 0.6 * mid);
    if (low >= 0) throw new Error(months[low] + ' looks incomplete for ' + s + '. Nothing was sent, the site keeps the last sales.');
  });
  const whole = v => Math.max(0, Math.round(v)), stores = [0, 1, 2, 3, 4, 5];
  const sum = (it, ms, i) => whole(ms.reduce((t, m) => t + (it.by[m] ? it.by[m].a[i] : 0), 0));
  const rows = Object.keys(items).filter(p => months.some(m => items[p].by[m])).map(p => {
    const it = items[p];
    return [p, it.name, it.cat, '', stores.map(i => months.map(m => whole(it.by[m] ? it.by[m].u[i] : 0))),
      stores.map(i => sum(it, months, i)), stores.map(i => sum(it, months.slice(-2), i))];
  });
  return { months: months, rows: rows };
}

// Fills row[3] (subcategory) of every item from the Subcategories tab, and that tab from the weekly report and GUESSED_SUBS.
// Returns true when the tab was changed.
function addSubcategories(book, rows) {
  let tab = book.getSheetByName(SUBS_TAB);
  const lines = tab && tab.getLastRow() > 1 ? tab.getRange(2, 1, tab.getLastRow() - 1, 4).getValues() : [], byPlu = {};
  lines.forEach(l => { byPlu[String(l[0]).trim()] = l; });
  let report = null, changed = 0;
  rows.forEach(r => {
    let l = byPlu[r[0]];
    if (l && salesTidy(l[3]) && l[2] === r[2]) { r[3] = salesTidy(l[3]); return; }
    report = report || reportSubs();
    const found = report[r[0]];
    r[3] = found && found[0] === r[2] ? found[1] : GUESSED_SUBS[r[0]] || '';
    if (!l) { lines.push(l = byPlu[r[0]] = [r[0], r[1], '', '']); changed++; }
    if (l[2] !== r[2] || l[3] !== r[3]) { l[2] = r[2]; l[3] = r[3]; changed++; }
  });
  if (!changed) return false;
  try {
    if (!tab) { tab = book.insertSheet(SUBS_TAB, book.getSheets().length); tab.setFrozenRows(1); }
    tab.getRange(1, 1, 1, 4).setValues([['PLU', 'Description', 'Category', 'Subcategory']]);
    tab.getRange(2, 1, lines.length, 4).setValues(lines);
    return true;
  } catch (e) { // no edit rights on the file: the site still gets the subcategories
    Logger.log('Could not write the ' + SUBS_TAB + ' tab: ' + e.message);
    return false;
  }
}

// { plu: [category, subcategory] } from the weekly report, the newest week wins
function reportSubs() {
  const tab = SpreadsheetApp.openById(REPORT_ID).getSheetByName(REPORT_RAW_TAB), last = tab.getLastRow(), out = {}, STEP = 60000;
  const head = tab.getRange(1, 1, 1, tab.getLastColumn()).getValues()[0].map(h => String(h).trim().toLowerCase());
  const week = head.indexOf('week number'), sub = head.indexOf('subcategory description'); // the category is the column before it
  for (let at = 2; at <= last; at += STEP) {
    const n = Math.min(STEP, last - at + 1), plus = tab.getRange(at, 1, n, 1).getValues();
    tab.getRange(at, week + 1, n, sub - week + 1).getValues().forEach((r, k) => {
      const plu = String(plus[k][0]).trim().replace(/^0+/, ''), when = salesNum(r[1]) * 100 + salesNum(r[0]), name = salesTidy(r[sub - week]);
      if (!plu || !name || (out[plu] && out[plu][2] > when)) return;
      out[plu] = [salesCategory(r[sub - week - 1]), salesTidy(name.replace(/^[^:]*\(\d+#*\):\s*/, '').replace(/\s*\(e\.g\..*/, '')), when];
    });
  }
  return out;
}

// Items the weekly report has no subcategory for. A guess from the name: correct it in the Subcategories tab.
const GUESSED_SUBS = {
  6340013825: 'BAKED GOODS-BAGELS&MUFFINS',
  7885851104: 'BAKED GOODS-WRAPS, FLATBREAD',
  81300202010: 'BAKED GOODS-GLUTEN FREE BREAD',
  6872136813: 'BAKED GOODS-OTHER FLOUR BREAD',
  620001: 'Carbonated Beverage',
  9047800237: 'Carbonated Beverage',
  622261: 'Carbonated Beverage',
  84981900106: 'Carbonated Beverage',
  85142400869: 'Water',
  8850267112822: 'Non Carbonated Beverage',
  75121715268: 'Non Carbonated Beverage',
  4901201158179: 'Coffee',
  8934683011942: 'Coffee',
  62817312068: 'Other Beverage',
  62013310512: 'Hot Breakfast',
  5844921241: 'Cold Breakfast',
  6889280931: 'Nut & Seed Butter',
  7752125161: 'Jam & Spread',
  66147520004: 'Canned/Jarred Fruit & Vegetable',
  77851801628: 'Canned/Jarred Seafood & Meat',
  8033162869743: 'Other Canned/Jarred, Dried & Pickled',
  8165208002: 'Other Canned/Jarred, Dried & Pickled',
  8165208003: 'Other Canned/Jarred, Dried & Pickled',
  62869327706: 'Eggs',
  62854600985: 'Pasta & Noodles & Wraps',
  6710213756: 'Pasta & Noodles & Wraps',
  5772600209: 'Milk & Cream',
  6491208545: 'Yogurt & Yogurt Drinks',
  6820032673: 'Yogurt & Yogurt Drinks',
  3696600613: 'Other Seasoning',
  1115222316: 'Other Seasoning',
  69081320011: 'Herb & Spice',
  67561900060: 'Herb & Spice',
  662352: 'Herb & Spice',
  62069823572: 'Other Condiment',
  62069815268: 'Other Condiment',
  62069823570: 'Other Condiment',
  66322110913: 'Other Condiment',
  80079411180: 'Other Condiment',
  62825079223: 'Soup & Sauce Mix',
  6972343076643: 'Soup & Sauce Mix',
  6909003888100: 'Ethnic',
  6909689904224: 'Ethnic',
  66466700200: 'Baking',
  62798706558: 'Prepared Meal',
  5877914275: 'Dessert',
  83713100018: 'Dessert',
  6592962003: 'Dessert',
  9583: 'Dessert',
  2340208702: 'Baked Goods & Waffles',
  6574333815: 'Body Care/Hygiene',
  7852202113: 'Body Care/Hygiene',
  6139840106: 'Body Care/Hygiene',
  6574333816: 'Body Care/Hygiene',
  3077217130: 'Cleaners',
  87680500045: 'Cleaners',
  7128710440: 'Other Kitchen Utensils',
  77851805283: 'Vinegar & Cooking Wine',
  4891434802010: 'Vinegar & Cooking Wine',
  72233781508: 'Vinegar & Cooking Wine',
  77851800778: 'Grains',
  70895350351: 'Grains',
  8165208564: 'Noodle',
  8801043057288: 'Instant Pasta/Noodles/Rice',
  8801117667405: 'Chips',
  6634321283: 'Chips',
  75752805449: 'Chips',
  75752805459: 'Chips',
  6634321238: 'Chips',
  6041008764: 'Chips',
  6041008756: 'Chips',
  6634357935: 'Other Plain & Salty Snacks',
  99048470026: 'Other Plain & Salty Snacks',
  81550601471: 'Other Plain & Salty Snacks',
  6634357914: 'Other Plain & Salty Snacks',
  3800233070019: 'Crackers & Crisp bread & Rusks',
  87259000096: 'Other Sweet Snacks',
  7622202269790: 'Chocolate & Chocolate Bars',
  6165901980: 'Cookies & Wafers & Cakes',
  70175068860: 'Cookies & Wafers & Cakes',
  7934400495: 'Cookies & Wafers & Cakes',
  81029100205: 'Cookies & Wafers & Cakes',
  99031254570: 'Bar',
  4899888175018: 'Sugar',
  69081300097: 'Honey',
  5944321358: 'Other Sweetener',
};
