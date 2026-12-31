import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCSV } from '../js/sheet.js';
import { rowsFromPaste, vendorsOf } from '../js/formsheet.js';

const line = o => Array.from({ length: 31 }, (_, i) => o[i] || '').join('\t');
const head = line({ 2: 'Main Theme', 4: 'Promo Start', 5: 'Promo End', 13: 'Store PLU', 14: 'Brand', 15: 'Item Description', 16: 'Size', 30: 'AD Special Application' });
const row = line({ 2: 'New Year', 4: '1/4/2027', 5: '1/31/2027', 13: '5772600109', 14: 'Island Farms', 15: 'Milk', 16: '4 L', 30: 'Flyer+End Cap' });
const flyer = line({ 2: 'New Year', 13: '111', 15: 'Flyer only', 30: 'Flyer' });
const want = r => assert.deepEqual(r.map(x => [x.theme, x.plu, x.brand, x.desc, x.size]), [['New Year', '5772600109', 'Island Farms', 'Milk', '4 L']]);

test('pasted rows with empty first columns stay in their columns', () => want(rowsFromPaste(parseCSV([row, flyer].join('\n')))));
test('pasted rows with the header row', () => want(rowsFromPaste(parseCSV([head, row, flyer].join('\n')))));
test('pasted rows with a title above the header row', () => want(rowsFromPaste(parseCSV(['Weekly Specials Form', head, row].join('\n')))));

test('vendor names for the store list: both when stores buy the same item from two, the endcap\'s own promo first', () => {
  const r = (theme, start, plu, vendor) => ({ theme, start, plu, vendor });
  const rows = [r('A', '2027-01-04', '0111', 'Vendor One'), r('A', '2027-01-04', '111', 'Vendor\nTwo'), r('A', '2027-01-04', '111', 'Vendor One'), r('B', '2027-02-01', '111', 'Vendor Three'), r('B', '2027-02-01', '222', 'Vendor Four'), r('B', '2027-02-01', '333', undefined)];
  assert.deepEqual(vendorsOf(rows, 'A|2027'), { p111: 'Vendor One / Vendor Two', p222: 'Vendor Four' });
});
