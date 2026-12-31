// The PDF a store gets with a planogram: pictures of the shelves, then a page each for the listed items, the new listings
// and the items that come off. Every item has a number: the same one on its shelf tag in the pictures and in the lists.
import { runsOf, placeRow, rowCap, rowUsed } from './flow.js';

const hOf = sh => sh.h || 34, EDGE = 5; // EDGE: cm, the shelf edge with the number tags
const before = (secs, si) => secs.slice(0, si).reduce((t, s) => t + s.w, 0);

// Every product of these sections in the order a person fills them: section, shelf from the top, left to right.
// flow: the sections are one long shelf. An item belongs to the section its middle stands in. x and w in cm from the left end.
export function itemsOn(secs, flow, widthOf) {
  const out = [];
  (flow ? runsOf(secs) : secs.map((s, i) => [i])).forEach(run => secs[run[0]].shelves.forEach((sh, i) => {
    const cap = rowCap(secs, run, i), row = placeRow(secs, run, i, widthOf, Math.min(1, cap / (rowUsed(secs, run, i, widthOf) || 1)));
    const left = before(secs, run[0]) + (rowCap(secs, run) - cap) / 2;
    run.forEach(si => secs[si].shelves[i].blocks.forEach((b, n) => {
      const x = left + row[si].xs[n], w = row[si].ws[n], mid = x + w / 2;
      out.push({ id: b.id, f: b.f, s: b.s || 1, x, w, sec: run.filter(q => left + row[q].sec <= mid).pop() ?? run[0], shelf: i });
    }));
  }));
  out.sort((a, b) => a.sec - b.sec || a.shelf - b.shelf || a.x - b.x);
  out.forEach((r, i) => { const p = out[i - 1]; r.n = i + 1; r.pos = p && p.sec === r.sec && p.shelf === r.shelf ? p.pos + 1 : 1; });
  return out;
}

// What may come off: items the store sells now, of the kinds on this plan, without a place anywhere in the store's planograms.
// Slowest first. sold: units a store sold in the last 2 months.
export function offPlan(products, onPlan, placed, store) {
  const kind = p => `${p.cat}|${p.sub}`, kinds = new Set(onPlan.map(kind)), sold = p => p.units ? p.units[store] : 0;
  return products.filter(p => sold(p) > 0 && kinds.has(kind(p)) && !placed.has(p.id)).sort((a, b) => sold(a) - sold(b));
}

// The name as the lists show it: the brand and the pack size have their own columns.
export function partsOf(p) {
  const size = (p.name.match(/\(([^()]*)\)\s*$/) || ['', ''])[1], name = p.name.replace(/\s*\([^()]*\)\s*$/, ''), brand = p.brand || '';
  return { brand, size, name: brand && name.toLowerCase().startsWith(brand.toLowerCase() + ' ') ? name.slice(brand.length).trim() : name };
}

// ---------- pictures ----------
const loadPics = async list => new Map(await Promise.all([...new Set(list)].map(async p => {
  const im = new Image(); im.src = p.src || '';
  try { await im.decode(); return [p.id, im]; } catch (e) { return [p.id, null]; }
})));

// Sections from..to at k px per cm. tags: with the item numbers. isNew(id): gets an orange outline and tag.
function drawSecs(secs, rows, P, pics, { from, to, k, tags, names, isNew }) {
  const tallOf = s => s.shelves.reduce((t, sh) => t + hOf(sh) + EDGE, 0), H = Math.max(...secs.map(tallOf));
  const x0 = before(secs, from), W = before(secs, to + 1) - x0, side = tags ? 9 : 0, head = tags ? 12 : 0;
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = Math.round((W + side) * k); c.height = Math.round((H + head) * k);
  g.scale(k, k); g.fillStyle = '#fff'; g.fillRect(0, 0, W + side, H + head); g.translate(side, head);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const text = (t, x, y, size, room, color) => { g.fillStyle = color; g.font = `600 ${size}px Geist, Arial, sans-serif`; g.fillText(t, x, y, room); };
  const top = (si, i) => H - secs[si].shelves.slice(i).reduce((t, sh) => t + hOf(sh) + EDGE, 0);
  for (let si = from; si <= to; si++) {
    const x = before(secs, si) - x0, s = secs[si];
    if (tags) text(names[si], x + s.w / 2, -6, 6, s.w - 4, '#2a1f1c');
    s.shelves.forEach((sh, i) => {
      const w = sh.w || s.w, at = x + (s.w - w) / 2;
      g.fillStyle = '#f5f2ec'; g.fillRect(at, top(si, i), w, hOf(sh));
      g.fillStyle = '#bdb7ae'; g.fillRect(at, top(si, i) + hOf(sh), w, EDGE);
      if (tags && si === from) text(i + 1, -side / 2, top(si, i) + hOf(sh) / 2, 6, side, '#8a2a2a');
    });
  }
  g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip();
  rows.forEach(r => {
    const p = P[r.id], sh = secs[r.sec].shelves[r.shelf], x = r.x - x0, y = top(r.sec, r.shelf) + hOf(sh), one = r.w / r.f, h = Math.min(p.h * one / p.w, hOf(sh) / r.s);
    if (x > W || x + r.w < 0) return;
    for (let a = 0; a < r.f; a++) for (let b = 1; b <= r.s; b++) {
      if (pics.get(r.id)) g.drawImage(pics.get(r.id), x + a * one, y - b * h, one, h); else { g.fillStyle = p.color; g.fillRect(x + a * one + .2, y - b * h, one - .4, h); }
    }
    const fresh = isNew(r.id);
    if (fresh) { g.strokeStyle = '#c26a00'; g.lineWidth = tags ? .7 : 1.2; g.strokeRect(x + .4, y - h * r.s, r.w - .8, h * r.s); }
    if (tags) {
      const w = Math.min(r.w - .4, 9);
      g.fillStyle = fresh ? '#c26a00' : '#fff'; g.fillRect(x + (r.w - w) / 2, y + .4, w, EDGE - .8);
      text(r.n, x + r.w / 2, y + EDGE / 2 + .1, 3.6, w - .5, fresh ? '#fff' : '#2a1f1c');
    }
  });
  g.restore();
  for (let si = from + 1; si <= to; si++) { g.fillStyle = '#8f8577'; g.fillRect(before(secs, si) - x0 - .3, H - Math.max(tallOf(secs[si - 1]), tallOf(secs[si])), .6, H); }
  return c;
}
// { cover, pages: [{ from, to, pic }] }: the whole fixture, then the sections close up, as many side by side as a page can take.
export async function drawPlan({ secs, rows, P, names, isNew }) {
  const pics = await loadPics(rows.map(r => P[r.id])), opt = { names, isNew }, W = before(secs, secs.length), tall = Math.max(...secs.map(s => s.shelves.reduce((t, sh) => t + hOf(sh) + EDGE, 0)));
  if (document.fonts) await document.fonts.ready;
  const draw = (o, px) => { const wide = before(secs, o.to + 1) - before(secs, o.from); return drawSecs(secs, rows, P, pics, { ...opt, ...o, k: px / Math.max(wide, tall * 1.4) }); };
  const pages = [];
  secs.forEach((s, si) => { const l = pages[pages.length - 1]; if (l && before(secs, si + 1) - before(secs, l.from) <= tall * 1.5) l.to = si; else pages.push({ from: si, to: si }); });
  return { cover: draw({ from: 0, to: secs.length - 1 }, Math.min(3200, Math.max(1600, W * 3))), pages: pages.map(o => ({ ...o, pic: draw({ ...o, tags: true }, 1600) })) };
}

// ---------- the PDF ----------
async function maker() {
  for (const f of ['jspdf-4.2.1.min.js', 'jspdf-autotable-5.0.9.min.js']) {
    if (f.includes('autotable') ? window.jspdf.jsPDF.API.autoTable : window.jspdf) continue;
    await new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('./vendor/' + f, import.meta.url); s.onload = ok; s.onerror = () => no(new Error('Could not load the PDF maker')); document.head.appendChild(s); });
  }
  return window.jspdf.jsPDF;
}
// o: { store, title, date, by, when, names, rows, P, pluOf(p), isNew(id), off: [products], art: drawPlan(…) }. Returns the jsPDF document.
export async function planPdf(o) {
  const JsPDF = await maker(), doc = new JsPDF({ unit: 'mm', format: 'letter', orientation: 'landscape', compress: true });
  const W = 279.4, H = 215.9, M = 12, INK = [42, 31, 28], MUT = [107, 95, 90], RED = [138, 42, 42], ORANGE = [178, 92, 0];
  const say = (t, x, y, size, color = INK, bold) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...color); doc.text(String(t), x, y); };
  const picture = (c, y, room) => { const k = Math.min((W - 2 * M) / c.width, room / c.height), w = c.width * k, h = c.height * k; doc.addImage(c.toDataURL('image/jpeg', .8), 'JPEG', (W - w) / 2, y, w, h); return y + h; };
  const fresh = o.rows.filter(r => o.isNew(r.id)), old = o.rows.filter(r => !o.isNew(r.id)), kinds = l => new Set(l.map(r => r.id)).size;

  say(o.title, M, 20, 22, RED, true); say(o.store, M, 28, 14);
  say([`Made ${o.date}`, o.by && `Please set up by ${o.by}`].filter(Boolean).join('  ·  '), M, 35, 10.5, MUT);
  [['Listed items', kinds(old), INK], ['New listings', kinds(fresh), ORANGE], ['Delisted items', o.off.length, RED]].forEach(([l, n, c], i) => { say(n, W - M - 108 + i * 38, 21, 20, c, true); say(l, W - M - 108 + i * 38, 28, 10, MUT); });
  const end = picture(o.art.cover, 42, 128);
  ['Set up the shelves section by section with the close-up pictures. The number under each item is its number in the lists.',
    `Listed items: already sold at your store${o.when ? ` (${o.when.replace(/^average of /, '')})` : ''}.`,
    'New listings, in orange: on this plan, but not listed at your store yet.',
    'Delisted items: not on the plan any more. Take them off the shelf.',
    'Shelf 1 is the top shelf. Place counts from the left.'].forEach((t, i) => say(t, M, end + 9 + i * 6, 10.5));

  o.art.pages.forEach(p => {
    doc.addPage(); const l = o.names.slice(p.from, p.to + 1);
    say(l.length > 1 ? `${l[0]} to ${l[l.length - 1]}` : l[0], M, 17, 16, RED, true); picture(p.pic, 22, H - 22 - 14);
  });

  const list = (title, note, color, head, body, none, cols) => {
    doc.addPage(); say(title, M, 17, 16, color, true); say(note, M, 23.5, 10, MUT);
    if (!body.length) { say(none, M, 36, 12); return; }
    doc.autoTable({ head: [head], body, startY: 28, margin: { left: M, right: M, top: 14, bottom: 14 }, theme: 'grid', rowPageBreak: 'avoid',
      styles: { font: 'helvetica', fontSize: 9, cellPadding: 1.5, textColor: INK, lineColor: [225, 217, 207], lineWidth: .2, valign: 'middle' }, headStyles: { fillColor: color, textColor: 255 }, columnStyles: cols });
  };
  const place = r => { const p = o.P[r.id], t = partsOf(p); return [r.n, o.names[r.sec], r.shelf + 1, r.pos, o.pluOf(p), t.brand, t.name, t.size, r.f + (r.s > 1 ? ` x ${r.s} high` : ''), o.isNew(r.id) ? 'New listing' : 'Listed', '']; };
  const HEAD = ['No.', 'Section', 'Shelf', 'Place', 'PLU', 'Brand', 'Item', 'Size', 'Facings', 'At your store', 'Done'];
  const wide = { 0: { cellWidth: 11 }, 1: { cellWidth: 30 }, 2: { cellWidth: 12 }, 3: { cellWidth: 12 }, 4: { cellWidth: 29 }, 5: { cellWidth: 34 }, 7: { cellWidth: 22 }, 8: { cellWidth: 19 }, 9: { cellWidth: 23 }, 10: { cellWidth: 13 } };
  list('Listed items', 'Already sold at your store. Put them where the plan shows.', RED, HEAD, old.map(place), 'No listed items on this plan.', wide);
  list('New listings', 'On this plan, but not listed at your store yet.', ORANGE, HEAD, fresh.map(place), 'No new listings on this plan.', wide);
  list('Delisted items', 'Not on the plan any more. Take these off the shelf.', RED, ['PLU', 'Brand', 'Item', 'Size', 'Kind', 'Done'], o.off.map(p => { const t = partsOf(p); return [o.pluOf(p), t.brand, t.name, t.size, p.sub || p.cat, '']; }), 'No delisted items with this plan.', { 0: { cellWidth: 32 }, 1: { cellWidth: 42 }, 3: { cellWidth: 26 }, 4: { cellWidth: 48 }, 5: { cellWidth: 13 } });

  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); say(`${o.store}  ·  ${o.title}  ·  ${o.date}`, M, H - 6, 8.5, MUT); say(`Page ${i} of ${n}`, W - M - 18, H - 6, 8.5, MUT); }
  doc.setProperties({ title: `${o.title}, ${o.store}` });
  return doc;
}
