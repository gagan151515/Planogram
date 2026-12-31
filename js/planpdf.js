// The PDF a store gets with a planogram: pictures of the shelves as they look on the website, then a page each for the
// listed items, the new listings and the delisted items. Every item has a number: the same one on its shelf tag in the pictures and in the lists.
import { runsOf, placeRow, rowCap, rowUsed } from './flow.js';

const before = (secs, si) => secs.slice(0, si).reduce((t, s) => t + s.w, 0);

// Every product of these sections in the order a person fills them: section, shelf from the top, left to right.
// flow: the sections are one long shelf. An item belongs to the section its middle stands in. key: its data-key on the screen (js/shelves.js).
export function itemsOn(secs, flow, widthOf) {
  const out = [];
  (flow ? runsOf(secs) : secs.map((s, i) => [i])).forEach(run => secs[run[0]].shelves.forEach((sh, i) => {
    const cap = rowCap(secs, run, i), row = placeRow(secs, run, i, widthOf, Math.min(1, cap / (rowUsed(secs, run, i, widthOf) || 1)));
    const left = before(secs, run[0]) + (rowCap(secs, run) - cap) / 2;
    run.forEach(si => secs[si].shelves[i].blocks.forEach((b, n) => {
      const x = left + row[si].xs[n], w = row[si].ws[n], mid = x + w / 2;
      out.push({ key: `${si}:${i}:${n}`, id: b.id, f: b.f, s: b.s || 1, x, w, sec: run.filter(q => left + row[q].sec <= mid).pop() ?? run[0], shelf: i });
    }));
  }));
  out.sort((a, b) => a.sec - b.sec || a.shelf - b.shelf || a.x - b.x);
  out.forEach((r, i) => { const p = out[i - 1]; r.n = i + 1; r.pos = p && p.sec === r.sec && p.shelf === r.shelf ? p.pos + 1 : 1; });
  return out;
}

// What the store carries that has no place: only of the categories on this plan, because one fixture says nothing about the rest.
// placed: every id with a place in the store. [{ cat, items: best sellers first, on, all }], on of the `all` items the store carries have a place.
// ok: at least half of them do. Below that the category is probably planned on another fixture that isn't filled yet. GUESS at the half
export function offPlan(products, onPlan, placed, store) {
  const key = p => `${p.cat}|${p.sub || ''}`, kinds = new Set(onPlan.map(key)), sold = p => (p.units ? p.units[store] : 0), by = new Map();
  products.forEach(p => { if (sold(p) > 0 && kinds.has(key(p))) by.set(key(p), [...(by.get(key(p)) || []), p]); });
  return [...by.values()].map(l => { const items = l.filter(p => !placed.has(p.id)).sort((a, b) => sold(b) - sold(a)), on = l.length - items.length; return { cat: l[0].sub || l[0].cat, items, on, all: l.length, ok: on * 2 >= l.length }; })
    .filter(g => g.items.length).sort((a, b) => a.cat.localeCompare(b.cat));
}

// The name as the lists show it: the brand and the pack size have their own columns.
export function partsOf(p) {
  const size = (p.name.match(/\(([^()]*)\)\s*$/) || ['', ''])[1], name = p.name.replace(/\s*\([^()]*\)\s*$/, ''), brand = p.brand || '';
  return { brand, size, name: brand && name.toLowerCase().startsWith(brand.toLowerCase() + ' ') ? name.slice(brand.length).trim() : name };
}

// ---------- pictures ----------
const uriOf = async src => { const b = await (await fetch(src)).blob(); return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); }); };
const TAG = 13, GUT = 30, PAD = 24; // px on the screen: the number tags and the room for the shelf numbers (both grow with u), and what sticks out past the first and last section

// Photographs the shelves on the screen (secsEl, .secs in js/editors.js): a copy without its buttons goes into an SVG, which the
// browser can draw at any size. { cover, pages: [{ from, to, pic }] }: the whole fixture, then the sections close up.
export async function drawPlan({ secsEl, rows, P, names, isNew }) {
  const c = secsEl.cloneNode(true), holder = document.createElement('div'), byKey = new Map(rows.map(r => [r.key, r]));
  c.querySelectorAll('button,input,.gauge,.hd,.ht,.ins,.kindbar').forEach(x => x.remove());
  c.classList.remove('show-no'); c.style.setProperty('--lip-h', getComputedStyle(secsEl).getPropertyValue('--lip-h')); // the switches over the shelves are for the screen only
  c.querySelectorAll('.sel,.found,.hint').forEach(x => x.classList.remove('sel', 'found', 'hint'));
  c.querySelectorAll('.sec .h').forEach(x => { x.style.visibility = 'hidden'; });
  c.style.cssText += `;width:${secsEl.scrollWidth}px;height:${secsEl.scrollHeight}px;overflow:visible;flex:none;margin:0`;
  holder.style.cssText = 'position:fixed;left:-30000px;top:0'; holder.append(c); document.body.append(holder);
  try {
    // every photo once, in the style, however many facings show it
    const ids = [...new Set(rows.map(r => r.id))], uris = await Promise.all(ids.map(id => P[id].src ? uriOf(P[id].src).catch(() => '') : ''));
    c.querySelectorAll('.blk').forEach(b => { const r = byKey.get(b.dataset.key); b.querySelectorAll('img').forEach(im => { im.removeAttribute('src'); if (r) im.classList.add('pp' + ids.indexOf(r.id)); }); });
    const o = c.getBoundingClientRect(), at = x => { const r = x.getBoundingClientRect(); return { l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top }; };
    const boxes = [...c.querySelectorAll('.sec .box')].map(x => ({ ...at(x), shelves: [...x.querySelectorAll('.shf')].map(at) }));
    const spots = [...c.querySelectorAll('.blk')].map(b => { const q = at(b); return { l: q.l, r1: q.r, r: byKey.get(b.dataset.key) }; }).filter(s => s.r);
    const css = document.createElement('style');
    css.textContent = [...document.styleSheets].flatMap(s => [...s.cssRules]).filter(r => !(r instanceof CSSFontFaceRule)).map(r => r.cssText).join('\n')
      + '*{animation:none!important;transition:none!important}' + uris.map((u, i) => u && `.pp${i}{content:url("${u}")}`).join('\n');
    holder.prepend(css); holder.style.cssText = '';
    const W = o.width, H = o.height, img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(holder)}</foreignObject></svg>`);
    await img.decode();
    await img.decode(); // the photos inside can come a moment after the picture itself
    if (document.fonts) await document.fonts.ready;
    const top = Math.min(...boxes.map(b => b.t)) - 6, bottom = Math.max(...boxes.map(b => b.b)) + 6, last = boxes.length - 1;
    const draw = (from, to, px, tags) => {
      const l = boxes[from].l - (from ? 0 : PAD), w = boxes[to].r + (to < last ? 0 : PAD) - l, u = Math.max(1, w / 480), gut = tags ? GUT * u : 0, head = gut, k = px / Math.max(w + gut, (bottom - top + head) * 1.4);
      const cv = document.createElement('canvas'), g = cv.getContext('2d');
      cv.width = Math.round((w + gut) * k); cv.height = Math.round((bottom - top + head) * k);
      g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
      g.scale(k, k); g.translate(gut - l, head - top);
      g.save(); g.beginPath(); g.rect(l, top, w, bottom - top); g.clip(); g.drawImage(img, 0, 0, W, H);
      const text = (t, x, y, size, room, color) => { g.fillStyle = color; g.font = `600 ${size}px Geist, Arial, sans-serif`; g.fillText(t, x, y, room); };
      g.textAlign = 'center'; g.textBaseline = 'middle';
      if (tags) spots.filter(s => s.r.sec >= from && s.r.sec <= to).forEach(s => { const sh = boxes[s.r.sec].shelves[s.r.shelf], tw = Math.min(s.r1 - s.l - .6, 24 * u), x = Math.max(boxes[from].l + tw / 2, Math.min(boxes[to].r - tw / 2, (s.l + s.r1) / 2)), fresh = isNew(s.r.id);
        g.fillStyle = fresh ? '#c26a00' : '#fff'; g.fillRect(x - tw / 2, sh.b - TAG * u + 1, tw, TAG * u); text(s.r.n, x, sh.b - TAG * u / 2 + 1.5, 10.5 * u, tw - 1.5, fresh ? '#fff' : '#2a1f1c'); });
      g.restore();
      if (tags) for (let i = from; i <= to; i++) { text(names[i], (boxes[i].l + boxes[i].r) / 2, top - 12 * u, 15 * u, boxes[i].r - boxes[i].l - 6, '#2a1f1c'); if (i === from) boxes[i].shelves.forEach((s, n) => text(n + 1, l - 14 * u, (s.t + s.b) / 2, 15 * u, 26 * u, '#8a2a2a')); }
      return cv;
    };
    const pages = [], room = (bottom - top) * 1.6;
    boxes.forEach((b, i) => { const p = pages[pages.length - 1]; if (p && b.r - boxes[p.from].l <= room) p.to = i; else pages.push({ from: i, to: i }); });
    return { cover: draw(0, last, Math.min(3200, Math.max(1600, W * 2.4))), pages: pages.map(p => ({ ...p, pic: draw(p.from, p.to, 1700, true) })) };
  } finally { holder.remove(); }
}

// ---------- the PDF ----------
async function maker() {
  for (const f of ['jspdf-4.2.1.min.js', 'jspdf-autotable-5.0.9.min.js']) {
    if (f.includes('autotable') ? window.jspdf.jsPDF.API.autoTable : window.jspdf) continue;
    await new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('./vendor/' + f, import.meta.url); s.onload = ok; s.onerror = () => no(new Error('Could not load the PDF maker')); document.head.appendChild(s); });
  }
  return window.jspdf.jsPDF;
}
// o: { store, title, date, by, when, names, rows, P, pluOf(p), isNew(id), off: [delisted products], art: drawPlan(…) }. Returns the jsPDF document.
export async function planPdf(o) {
  const JsPDF = await maker(), doc = new JsPDF({ unit: 'mm', format: 'letter', orientation: 'landscape', compress: true });
  const W = 279.4, H = 215.9, M = 12, INK = [42, 31, 28], MUT = [107, 95, 90], RED = [138, 42, 42], ORANGE = [178, 92, 0], GREY = [70, 70, 70];
  const say = (t, x, y, size, color = INK, bold) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...color); doc.text(String(t), x, y); };
  const picture = (c, y, room) => { const k = Math.min((W - 2 * M) / c.width, room / c.height), w = c.width * k, h = c.height * k; doc.addImage(c.toDataURL('image/jpeg', .8), 'JPEG', (W - w) / 2, y, w, h); return y + h; };
  const fresh = o.rows.filter(r => o.isNew(r.id)), old = o.rows.filter(r => !o.isNew(r.id)), kinds = l => new Set(l.map(r => r.id)).size;

  say(o.title, M, 20, 22, RED, true); say(o.store, M, 28, 14);
  say([`Made ${o.date}`, o.by && `Please set up by ${o.by}`].filter(Boolean).join('  ·  '), M, 35, 10.5, MUT);
  [['Listed items', kinds(old), INK], ['New listings', kinds(fresh), ORANGE], ['Delisted items', o.off.length, GREY]].forEach(([l, n, c], i) => { say(n, W - M - 100 + i * 36, 21, 20, c, true); say(l, W - M - 100 + i * 36, 28, 10, MUT); });
  const end = picture(o.art.cover, 42, 128);
  ['Set up the shelves section by section with the close-up pictures. The number under each item is its number in the lists.',
    `Listed items: already sold at your store${o.when ? ` (${o.when.replace(/^average of /, '')})` : ''}.`,
    'New listings, in orange: on this plan, but not listed at your store yet.',
    'Delisted items: sold at your store now, but not on the plan. Take them off the shelf and do not order them again.',
    'Shelf 1 is the top shelf. Place counts from the left.'].forEach((t, i) => say(t, M, end + 8 + i * 5.5, 10.5));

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
  list('Delisted items', 'Your store sells these now, but they are not on the plan. Take them off the shelf and do not order them again.', GREY, ['PLU', 'Brand', 'Item', 'Size', 'Category', 'Done'],
    o.off.map(p => { const t = partsOf(p); return [o.pluOf(p), t.brand, t.name, t.size, p.sub || p.cat, '']; }), 'No delisted items with this plan.', { 0: { cellWidth: 32 }, 1: { cellWidth: 42 }, 3: { cellWidth: 26 }, 4: { cellWidth: 48 }, 5: { cellWidth: 13 } });

  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); say(`${o.store}  ·  ${o.title}  ·  ${o.date}`, M, H - 6, 8.5, MUT); say(`Page ${i} of ${n}`, W - M - 18, H - 6, 8.5, MUT); }
  doc.setProperties({ title: `${o.title}, ${o.store}` });
  return doc;
}
