// What staff change on the products list: items added by hand, items taken off, and photos. The list itself is sent again
// every day by the Google script, so the changes are kept apart (one row "feed:item:<PLU>" each) and laid over it. No DOM here.
// A change: { plu, name, cat, sub, stores: [true, …], photo, off }. Without a name it only changes an item that is in the list.
export const ownPhotos = {}; // PLU -> the photo somebody picked

// shortcut: an item nobody sold yet counts as carried with next to no units, until carrying is saved apart from the sales.
const NONE = 1e-9;
export function withEdits(items, edits, stores = 6) {
  const by = new Map(edits.map(e => [e.plu, e])), have = new Set(items.map(r => r[0]));
  return [...items.filter(r => !by.get(r[0])?.off),
    ...edits.filter(e => e.name && !e.off && !have.has(e.plu)).map(e => [e.plu, e.name, e.cat, e.sub || '', Array.from({ length: stores }, (_, i) => (e.stores[i] ? NONE : 0)), Array(stores).fill(0), 0])];
}

// What was typed, checked: { item } or { error, field }
export function checkItem({ plu, name, cat, sub, stores }, items, edits, isNew) {
  const no = (error, field) => ({ error, field });
  plu = String(plu).replace(/\D/g, '').replace(/^0+/, ''); name = name.trim().replace(/\s+/g, ' ');
  if (!plu || plu.length > 14) return no('Type the PLU or barcode: numbers only.', 'plu');
  if (isNew && edits.some(e => e.plu === plu && e.off)) return no('This item was removed before. Close this and press Removed items to bring it back.', 'plu');
  const had = isNew && items.find(r => r[0] === plu);
  if (had) return no(`This PLU is already in the list: ${had[1]}.`, 'plu');
  if (!name) return no('Type the name of the item.', 'name');
  if (!cat) return no('Choose the main category, so the item shows up on the right shelves.', 'cat');
  if (!stores.some(Boolean)) return no('Tick at least one store.', 'store');
  return { item: { plu, name, cat, sub, stores } };
}

// Cleans a photo with a plain background (d: RGBA, changed in place): makes the background see-through, and light that is
// dull white again. Only from the edges inwards, so white inside the pack stays. false: the background isn't plain, nothing changed.
export function clearBack(d, w, h) {
  const edge = []; for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x); for (let y = 1; y < h - 1; y++) edge.push(y * w, y * w + w - 1);
  const bg = [0, 1, 2].map(c => edge.map(i => d[i * 4 + c]).sort((a, b) => a - b)[edge.length >> 1]);
  const far = i => (d[i * 4 + 3] < 20 ? 0 : Math.max(...bg.map((b, c) => Math.abs(d[i * 4 + c] - b))));
  const NEAR = 26, SOFT = 50; // GUESS: how much the background may vary, and where the pack surely starts
  if (edge.filter(i => far(i) <= NEAR).length < edge.length * .75) return false; // the pack may touch a side
  const seen = new Uint8Array(w * h), todo = edge.filter(i => far(i) <= NEAR); todo.forEach(i => { seen[i] = 1; });
  const rim = [];
  while (todo.length) {
    const i = todo.pop(), x = i % w;
    for (const j of [x && i - 1, x < w - 1 && i + 1, i >= w && i - w, i < w * (h - 1) && i + w]) {
      if (j === false || (j === 0 && i !== 1 && i !== w) || seen[j]) continue;
      if (far(j) <= NEAR) { seen[j] = 1; todo.push(j); } else rim.push(j);
    }
  }
  rim.forEach(i => { if (!seen[i]) { const f = far(i); if (f < SOFT) d[i * 4 + 3] = Math.round(d[i * 4 + 3] * (f - NEAR) / (SOFT - NEAR)); seen[i] = 2; } });
  const light = Math.min(...bg) > 150 ? bg.map(b => Math.min(1.4, 255 / b)) : [1, 1, 1];
  for (let i = 0; i < w * h; i++) { if (seen[i] === 1) d[i * 4 + 3] = 0; else for (let c = 0; c < 3; c++) d[i * 4 + c] = Math.min(255, d[i * 4 + c] * light[c]); }
  return true;
}
// The part of the photo that is not empty: { x, y, w, h }
export function boxOf(d, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = y; }
  return x1 < 0 ? { x: 0, y: 0, w, h } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
