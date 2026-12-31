// One aisle side is one long run of shelf: products are saved per section, but they sit next to each other
// and may cross from one section into the next. This works out where everything goes. No DOM here.
const hOf = sh => sh.h || 34;
const sameShelves = (a, b) => a.shelves.length === b.shelves.length && a.shelves.every((sh, i) => Math.abs(hOf(sh) - hOf(b.shelves[i])) < .1);
const CLOSE = .25; // an empty end shorter than this part of a section closes up. More than that stays: it is room to fill.

// Neighbouring sections whose shelves line up form one run: [[0, 1, 2]], or [[0], [1, 2]] if section 1 has other heights.
export function runsOf(secs) {
  const runs = [];
  secs.forEach((s, i) => { if (i && sameShelves(secs[i - 1], s)) runs[runs.length - 1].push(i); else runs.push([i]); });
  return runs;
}
export const runAt = (secs, si) => runsOf(secs).find(r => r.includes(si));
const lenOf = (sh, widthOf) => sh.blocks.reduce((t, b) => t + widthOf(b.id) * b.f, 0);
// A shelf is as wide as its section, unless it has its own width (the steps of an island).
export const wideOf = (sec, sh) => sh.w || sec.w;
export const rowCap = (secs, run, i) => run.reduce((t, si) => t + (i == null ? secs[si].w : wideOf(secs[si], secs[si].shelves[i])), 0);
export const rowUsed = (secs, run, i, widthOf) => run.reduce((t, si) => t + lenOf(secs[si].shelves[i], widthOf), 0);

// Where the products of each section stand on shelf i, in cm from the start of the run: { si: { sec, x, len, xs, ws } }.
// xs and ws: the start and width of every product. x: where the first one starts, len: the widths together.
// They start at their own section, later if the products before them need the space, and earlier if the ones after do.
// A section's first product with `at` (cm from the section's left edge, see holdRow) stays there until the products before it need the space. The others stand against it.
// k < 1 draws everything smaller (Squeeze to fit).
export function placeRow(secs, run, i, widthOf, k = 1) {
  const out = {}, all = [], cap = rowCap(secs, run);
  let sec = 0, end = 0;
  run.forEach(si => {
    const w = wideOf(secs[si], secs[si].shelves[i]), gap = sec - end, start = gap > 0 && end > 0 && gap < w * CLOSE ? end : Math.max(sec, end);
    out[si] = { sec, x: start, len: 0, xs: [], ws: [] };
    secs[si].shelves[i].blocks.forEach((b, n) => {
      const at = n || k < 1 || b.at == null ? null : b.at === 1 ? 0 : b.at; // 1: saved on 2026-12-29, meant the left edge
      const p = { si, sec, held: at != null, next: n > 0, close: w * CLOSE, w: widthOf(b.id) * b.f * k };
      p.x = p.held ? Math.max(sec + at, end) : n ? end : start;
      end = p.x + p.w; all.push(p);
    });
    sec += w;
  });
  let limit = cap;
  if (rowUsed(secs, run, i, widthOf) * k <= cap + .01) all.slice().reverse().forEach(p => { p.x = Math.max(0, Math.min(p.x, limit - p.w)); limit = p.x; });
  // Moving toward the start can leave a gap open somewhere inside a section: close it, the free space goes to the end.
  end = 0;
  all.forEach(p => {
    if (end && !p.held && (p.next || p.x < p.sec || p.x - end < p.close)) p.x = end;
    end = p.x + p.w;
    const o = out[p.si]; if (!o.xs.length) o.x = p.x;
    o.xs.push(p.x); o.ws.push(p.w); o.len += p.w;
  });
  return out;
}

// The kinds of products next to each other on shelf i: [{ key, si, x, w }], x and w in cm, x from the left edge of section si.
// Another key ends one, and so does empty space wide enough to fill.
export function kindRows(secs, run, i, widthOf, keyOf, k = 1) {
  const out = [], cap = rowCap(secs, run, i), at = placeRow(secs, run, i, widthOf, k);
  let end = 0;
  run.forEach(si => secs[si].shelves[i].blocks.forEach((b, n) => {
    const key = keyOf(b.id), last = out[out.length - 1], x = at[si].xs[n], to = Math.min(cap, x + at[si].ws[n]);
    if (!key || to <= x) return;
    if (last && last.key === key && x - end < CLOSE * wideOf(secs[si], secs[si].shelves[i])) last.w = to - last.from; else out.push({ key, si, from: x, x: x - at[si].sec, w: to - x });
    end = to;
  }));
  return out;
}

// Call before a change on shelf i, and what it returns after: every section keeps its place, whatever happens to the sections next to it.
// A section that loses a product closes up to its own left edge. It never moves into the section before it.
export function holdRow(secs, run, i, widthOf, k = 1) {
  const was = placeRow(secs, run, i, widthOf, k), had = new Map(run.map(si => [si, secs[si].shelves[i].blocks.slice()]));
  return () => run.forEach(si => {
    const l = secs[si].shelves[i].blocks, old = had.get(si), off = was[si].x - was[si].sec;
    l.forEach(b => { delete b.at; });
    if (l.length) l[0].at = l[0] === old[0] && (off < 0 || old.every(b => l.includes(b))) ? Math.round(off * 100) / 100 : 0;
  });
}

// The empty space after the last product of section si on shelf i, in cm: up to the end of the section, or to a product of the next one.
export function gapIn(secs, run, si, i, widthOf) {
  const at = placeRow(secs, run, i, widthOf), me = at[si], n = me.xs.length, next = run.slice(run.indexOf(si) + 1).find(q => at[q].xs.length);
  const end = Math.min(me.sec + wideOf(secs[si], secs[si].shelves[i]), next == null ? Infinity : at[next].x);
  return Math.max(0, Math.min(end - (n ? me.xs[n - 1] + me.ws[n - 1] : me.x), rowCap(secs, run, i) - rowUsed(secs, run, i, widthOf)));
}

// How full one side is, in %, and how full each section looks: products count where they stand.
export function flowFill(secs, widthOf) {
  let used = 0, cap = 0;
  runsOf(secs).forEach(run => { const c = rowCap(secs, run); secs[run[0]].shelves.forEach((sh, i) => { used += Math.min(c, rowUsed(secs, run, i, widthOf)); cap += c; }); });
  return { used, cap };
}
export function coverOf(secs, widthOf) {
  const used = secs.map(() => 0), wide = (si, i) => wideOf(secs[si], secs[si].shelves[i]);
  runsOf(secs).forEach(run => secs[run[0]].shelves.forEach((sh, i) => {
    const row = Object.values(placeRow(secs, run, i, widthOf));
    row.forEach(p => p.xs.forEach((x, m) => run.forEach((si, n) => { const a = row[n].sec; used[si] += Math.max(0, Math.min(a + wide(si, i), x + p.ws[m]) - Math.max(a, x)); })));
  }));
  return used.map((u, si) => Math.round(100 * u / secs[si].shelves.reduce((t, sh, i) => t + wide(si, i), 0)));
}
// Shelves that hold more than fits.
export const overRows = (secs, widthOf) => runsOf(secs).reduce((t, run) => t + secs[run[0]].shelves.filter((sh, i) => rowUsed(secs, run, i, widthOf) > rowCap(secs, run, i) + .01).length, 0);

// Take facings off the shelves that hold too much, always from the product with the most, until they fit.
// Every product keeps at least one. `may` limits which products can shrink. Returns how many facings came off.
export function trimRows(secs, widthOf, may = () => true) {
  let off = 0;
  runsOf(secs).forEach(run => secs[run[0]].shelves.forEach((sh, i) => {
    const cap = rowCap(secs, run, i);
    let used = rowUsed(secs, run, i, widthOf);
    while (used > cap + .01) {
      const b = run.flatMap(si => secs[si].shelves[i].blocks).filter(x => x.f > 1 && may(x)).sort((p, q) => q.f - p.f || widthOf(q.id) - widthOf(p.id))[0];
      if (!b) break;
      b.f--; off++; used -= widthOf(b.id);
    }
  }));
  return off;
}

// Take off whatever runs past the end: facings that don't fit, then every product after them, in shelf order.
// Returns the ids of the products that left the shelf completely, and how many facings came off.
export function cutRows(secs, widthOf) {
  const gone = [];
  let facings = 0;
  runsOf(secs).forEach(run => secs[run[0]].shelves.forEach((sh, i) => {
    let room = rowCap(secs, run, i) + .01, full = false;
    run.forEach(si => {
      const shelf = secs[si].shelves[i];
      shelf.blocks = shelf.blocks.filter(b => {
        const f = full ? 0 : Math.min(b.f, Math.floor(room / widthOf(b.id)));
        if (f < b.f) { full = true; facings += b.f - f; }
        room -= f * widthOf(b.id);
        if (f) b.f = f; else gone.push(b.id);
        return f > 0;
      });
    });
  }));
  return { gone, facings };
}
// The products that are really on the shelves, without what runs past the end. Changes nothing.
export function idsOn(secs, widthOf) {
  const copy = secs.map(s => ({ w: s.w, shelves: s.shelves.map(sh => ({ h: sh.h, w: sh.w, blocks: (sh.blocks || []).map(b => ({ ...b })) })) }));
  cutRows(copy, widthOf);
  return copy.flatMap(s => s.shelves.flatMap(sh => sh.blocks.map(b => b.id)));
}
