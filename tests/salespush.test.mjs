// The Google script that sends the monthly sales, run against a pretend file
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { gzipSync, gunzipSync } from 'node:zlib';

const read = f => readFileSync(new URL('../apps-script/' + f, import.meta.url), 'utf8');
const STORES = ['Austin', 'Kingsway', 'Pitt Meadows', 'M207', 'Maple Ridge', 'Richmond'];
const HEAD = ['#', 'Description', 'Wt.', 'Qty', '$ Avg', 'Amount', 'Ratio%', 'Cost', '$ Profit', '% Profit', 'Store', 'Month', 'Year', 'Full Description', 'Category Description'];
const WEEKLY = ['#', 'Store', 'Week number', 'Year', 'Avg Cost', 'Category #', '  ', 'Subcategory Description'];

const sheet = cells => ({
  cells, getLastRow: () => cells.length, getLastColumn: () => cells[0].length, setFrozenRows() {},
  getRange: (r, c, n, w) => ({
    getValues: () => cells.slice(r - 1, r - 1 + n).map(l => l.slice(c - 1, c - 1 + w)),
    setValues: v => v.forEach((l, i) => { cells[r - 1 + i] = [...l]; }),
  }),
});
function run(monthly, weekly, canEdit = true) {
  const tabs = { 'All Months Data': sheet(monthly) }, sent = [], props = {};
  const book = { getSheetByName: n => tabs[n] || null, getSheets: () => Object.values(tabs), insertSheet: n => { if (!canEdit) throw new Error('no edit rights'); return tabs[n] = sheet([]); } };
  const box = vm.createContext({
    SpreadsheetApp: { openById: id => id === 'PASTE_MONTHLY_SALES_FILE_ID' ? book : { getSheetByName: () => sheet(weekly) }, flush() {} },
    DriveApp: { getFileById: () => ({ getLastUpdated: () => new Date(0) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k], setProperty: (k, v) => { props[k] = v; } }) },
    Logger: { log() {} }, Utilities: { newBlob: s => s, gzip: s => ({ getBytes: () => gzipSync(s) }), base64Encode: b => b.toString('base64') },
    rpc: (name, body) => sent.push([name, { ...body.p_feed, months: [...body.p_feed.months], rows: JSON.parse(gunzipSync(Buffer.from(body.p_feed.rows[0], 'base64'))) }]),
  });
  vm.runInContext(read('ProductsPush.gs') + read('SalesPush.gs'), box);
  return { push: () => vm.runInContext('pushSales()', box), sent, tabs, props };
}
const line = (plu, qty, amount, store, month, year, name, cat) => [plu, name, '', qty, '', amount, '', 9, 9, 9, store, month, year, name, cat];
// Dec 2025 to Nov 2026, one jam in every store
const year = () => [HEAD, ...Array.from({ length: 12 }, (_, i) => STORES.map(s => line(500, 10, 40, s, i ? i : 12, i ? 2026 : 2025, 'Jam', 'Breakfast (401###)'))).flat()];
const weekly = [WEEKLY, [500, 'Austin', 40, 2026, 1, 401001, 'Breakfast (401###)', 'Breakfast (401001): Jam & Spread (e.g. Marmalade)']];

test('sends 12 months per store with the subcategory, without cost', () => {
  const m = year(); m.push(line('0000000620001', '1,002', '2,004.40', 'Richmond', 11, 2026, 'Canada Dry', 'Beverage (403###)'), line(1, 99, 9, 'Austin', 11, 2026, 'Bottle return', 'Other'));
  const g = run(m, weekly); g.push();
  const [name, feed] = g.sent[0], jam = feed.rows.find(r => r[0] === '500'), pop = feed.rows.find(r => r[0] === '620001');
  assert.equal(name, 'push_sales_feed');
  assert.deepEqual([feed.months[0], feed.months[11], feed.rows.length], ['2025-12', '2026-11', 2]);
  assert.deepEqual(jam, ['500', 'Jam', 'Breakfast', 'Jam & Spread', Array(6).fill(Array(12).fill(10)), Array(6).fill(480), Array(6).fill(80)]);
  assert.deepEqual([pop[3], pop[4][5][11], pop[6][5]], ['Carbonated Beverage', 1002, 2004]); // not in the weekly report: the guess
  assert.deepEqual(g.tabs.Subcategories.cells[1], ['500', 'Jam', 'Breakfast', 'Jam & Spread']);
});

test('a subcategory typed in the tab is kept and sent', () => {
  const g = run(year(), weekly); g.push();
  g.tabs.Subcategories.cells[1][3] = 'My own'; g.push();
  assert.equal(g.sent[1][1].rows[0][3], 'My own');
  assert.equal(g.tabs.Subcategories.cells[1][3], 'My own');
});

test('without edit rights the sales still go, and no other tab changes', () => {
  const m = year(), copy = JSON.stringify(m), g = run(m, weekly, false); g.push();
  assert.equal(g.sent[0][1].rows[0][3], 'Jam & Spread');
  assert.deepEqual([Object.keys(g.tabs), JSON.stringify(m)], [['All Months Data'], copy]);
});

test('a missing or half filled month sends nothing', () => {
  const gap = run(year().filter(r => r[11] !== 5), weekly);
  assert.throws(gap.push, /month is missing/);
  const half = run(year().filter(r => !(r[11] === 11 && r[10] === 'M207')), weekly);
  assert.throws(half.push, /2026-11 looks incomplete for m207/);
  assert.deepEqual([gap.sent, half.sent, gap.props.salesEdited], [[], [], undefined]);
});
