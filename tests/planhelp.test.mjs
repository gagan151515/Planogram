import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { HELP } from '../js/pricehelp.js';
import '../js/planhelp.js';

test('every question mark on the planogram screens has a text, and every text is used', () => {
  const code = fs.readdirSync('js').filter(f => f.endsWith('.js') && f !== 'planhelp.js').map(f => fs.readFileSync('js/' + f, 'utf8')).join('');
  const used = new Set(code.match(/'pl-\w+'/g).map(s => s.slice(1, -1))), have = Object.keys(HELP).filter(k => k.startsWith('pl-'));
  assert.deepEqual([...used].sort(), have.sort());
  have.forEach(k => { const [title, text] = HELP[k], t = typeof text === 'function' ? text() : text; assert.ok(title && t && !/undefined|NaN/.test(t), k); });
});
