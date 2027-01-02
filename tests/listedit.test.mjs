import test from 'node:test';
import assert from 'node:assert/strict';
import { withEdits, checkItem, clearBack, boxOf } from '../js/listedit.js';

const row = (plu, name) => [plu, name, 'Frozen', 'Pizza', [5, 0, 0, 0, 0, 0], [50, 0, 0, 0, 0, 0], 5];
test('added and removed items are laid over the list that is sent every day', () => {
  const sent = [row('1', 'A'), row('2', 'B')], all = [true, true, false, true, true, true];
  const edits = [{ plu: '1', off: true }, { plu: '2', photo: 'x' }, { plu: '3', name: 'C', cat: 'Frozen', stores: all }, { plu: '4', name: 'D', cat: 'Frozen', stores: all, off: true }];
  const got = withEdits(sent, edits);
  assert.deepEqual(got.map(r => r[0]), ['2', '3']);
  assert.deepEqual(got[1][4].map(u => u > 0), all);
  assert.equal(sent.length, 2);
  assert.equal(withEdits([...sent, row('3', 'C sold')], edits).find(r => r[0] === '3')[1], 'C sold'); // once it sells, the list has it
});
test('a new item is checked', () => {
  const ok = { plu: '0062 7', name: ' New  item ', cat: 'Frozen', sub: '', stores: [true] }, bad = (x, edits = []) => checkItem({ ...ok, ...x }, [row('1', 'A')], edits, true).field;
  assert.deepEqual(checkItem(ok, [], [], true).item, { plu: '627', name: 'New item', cat: 'Frozen', sub: '', stores: [true] });
  assert.deepEqual([bad({ plu: '01' }), bad({ plu: 'x' }), bad({ name: ' ' }), bad({ cat: '' }), bad({ stores: [false] }), bad({ plu: '9' }, [{ plu: '9', off: true }])], ['plu', 'plu', 'name', 'cat', 'store', 'plu']);
});
test('only the plain background is cleared, not white inside the pack', () => {
  const W = 20, H = 20, d = new Uint8ClampedArray(W * H * 4), put = (x, y, c) => d.set([c, c, c, 255], (y * W + x) * 4), a = (x, y) => d[(y * W + x) * 4 + 3];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(x, y, x > 4 && x < 15 && y > 3 && y < 16 ? (x > 7 && x < 12 && y > 7 && y < 12 ? 230 : 60) : 230);
  assert.ok(clearBack(d, W, H));
  assert.deepEqual([a(0, 0), a(1, 0), a(4, 10), a(5, 10), a(9, 9)], [0, 0, 0, 255, 255]);
  assert.deepEqual(boxOf(d, W, H), { x: 5, y: 4, w: 10, h: 12 });
  const busy = new Uint8ClampedArray(W * H * 4).map((_, i) => (i % 4 === 3 ? 255 : (i * 97) % 256));
  assert.equal(clearBack(busy, W, H), false);
});
