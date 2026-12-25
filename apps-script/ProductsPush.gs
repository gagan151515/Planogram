/**
 * Sends the products list (which store sells what) from the LBoss weekly report to the Planogram website, once a day.
 *
 * Runs under YOUR Google account, so the report stays restricted. It sends, for each item sold in the last 8 weeks:
 * PLU, description, category, subcategory, and units and sales per store. Costs and profits are never sent.
 * On the site only signed-in staff can read it.
 *
 * Set up once:
 *  1. In Supabase → SQL Editor, run supabase/products-feed.sql.
 *  2. Open the Google script project that already holds EndcapPush.gs. Press + next to Files → Script,
 *     name it Products, and paste this whole file over the sample code. Save. (It uses the secret from the other file.)
 *  3. At the top pick the function "setupProducts" and click Run. It takes a minute or two.
 * After that it looks at the report every morning. Click Run on "pushProducts" any time to send straight away.
 * If you ever run "setup" in the other file again, run "setupProducts" again too, because "setup" clears all timers.
 */
const REPORT_ID = 'PASTE_LBOSS_WEEKLY_REPORT_ID';
const REPORT_NAMES_TAB = 'LFM Grocery PLU by Store Report (LBoss Data)'; // A description, B PLU, from row 7
const REPORT_RAW_TAB = 'Weekly LBoss PLU Raw Data';
const REPORT_WEEKS = 8;
// Store names in the report, in the site's store order (s1…s6)
const REPORT_STORES = ['austin', 'kingsway', 'pitt meadows', 'm207', 'maple ridge', 'richmond'];

function setupProducts() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'dailyProducts').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('dailyProducts').timeBased().everyDays(1).atHour(6).create();
  pushProducts();
}

// Reading the report takes a while, so skip it on days when nobody changed it.
function dailyProducts() {
  const edited = String(DriveApp.getFileById(REPORT_ID).getLastUpdated().getTime());
  if (PropertiesService.getScriptProperties().getProperty('productsEdited') !== edited) pushProducts();
}

function pushProducts() {
  const edited = String(DriveApp.getFileById(REPORT_ID).getLastUpdated().getTime());
  const feed = productsFeed(SpreadsheetApp.openById(REPORT_ID));
  if (!feed.count) throw new Error('No sales found in the report. Nothing was sent, the site keeps the last list.');
  feed.at = new Date().toISOString();
  rpc('push_products_feed', { p_feed: feed });
  PropertiesService.getScriptProperties().setProperty('productsEdited', edited);
  Logger.log('Sent ' + feed.count + ' products to the Planogram site.');
}

function productsFeed(book) {
  const raw = book.getSheetByName(REPORT_RAW_TAB), last = raw.getLastRow();
  const head = raw.getRange(1, 1, 1, 19).getValues()[0].map(h => String(h).trim().toLowerCase());
  ['#', 'description', 'qty', 'amount', 'store', 'week number', 'year', 'subcategory description'].forEach(h => {
    if (head.indexOf(h) < 0) throw new Error('The column "' + h + '" is missing in ' + REPORT_RAW_TAB + '. Nothing was sent.');
  });
  const C = { plu: head.indexOf('#'), name: head.indexOf('description'), qty: head.indexOf('qty'), sales: head.indexOf('amount'), store: head.indexOf('store'), week: head.indexOf('week number'), year: head.indexOf('year'), sub: head.indexOf('subcategory description') };
  C.cat = C.sub - 1; // its heading is blank in the report
  const num = v => (typeof v === 'number' ? v : Number(String(v).replace(/,/g, '')) || 0);
  const weekOf = r => num(r[C.year]) * 100 + num(r[C.week]);

  // The newest weeks in the report
  const seen = {};
  const from = Math.min(C.week, C.year), yw = raw.getRange(2, from + 1, last - 1, Math.abs(C.week - C.year) + 1).getValues();
  yw.forEach(r => { const w = num(r[C.year - from]) * 100 + num(r[C.week - from]); if (w > 100) seen[w] = 1; });
  const weeks = Object.keys(seen).map(Number).sort((a, b) => b - a).slice(0, REPORT_WEEKS);

  const items = {}, STEP = 30000;
  for (let at = 2; at <= last; at += STEP) {
    raw.getRange(at, 1, Math.min(STEP, last - at + 1), 19).getValues().forEach(r => {
      const w = weekOf(r), i = REPORT_STORES.indexOf(String(r[C.store]).trim().toLowerCase()), plu = String(r[C.plu]).trim();
      if (!plu || i < 0 || weeks.indexOf(w) < 0) return;
      const it = items[plu] || (items[plu] = { name: r[C.name], cat: r[C.cat], sub: r[C.sub], units: [0, 0, 0, 0, 0, 0], sales: [0, 0, 0, 0, 0, 0], recent: 0 });
      const q = num(r[C.qty]);
      it.units[i] += q; it.sales[i] += num(r[C.sales]);
      if (w >= weeks[Math.min(1, weeks.length - 1)]) it.recent += q; // the last 2 weeks
    });
  }
  // The report tab has the full product names; the raw data has short register names.
  const names = {}, tab = book.getSheetByName(REPORT_NAMES_TAB);
  tab.getRange(7, 1, tab.getLastRow() - 6, 2).getValues().forEach(r => { if (r[0] && r[1]) names[String(r[1]).trim()] = r[0]; });

  const tidy = s => String(s).replace(/\s+/g, ' ').trim();
  const category = s => ({ Unategorized: 'Uncategorized', 'BAKED GOODS': 'Baked Goods' }[tidy(s)] || tidy(tidy(s).replace(/\s*\(\d{3}###\)/g, '')) || 'Uncategorized');
  const subcategory = s => tidy(tidy(s).replace(/^[^:]*\(\d+#*\):\s*/, '').replace(/\s*\(e\.g\..*/, ''));
  const units = v => Math.max(0, Math.round(v * 10) / 10);
  const list = Object.keys(items).filter(p => items[p].units.some(u => u > 0)).map(p => {
    const it = items[p];
    return [p, tidy(names[p] || it.name), category(it.cat), subcategory(it.sub), it.units.map(units), it.sales.map(v => Math.max(0, Math.round(v))), Math.max(0, Math.round(it.recent))];
  });
  return { weeks: weeks.length, count: list.length, items: list };
}
