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

// Where each section's products start on shelf i, in cm from the start of the run: { si: { sec, x, len } }.
// They start at their own section, later if the products before them need the space, and earlier if the ones after do.
// A section's first product with `at` (cm from the section's left edge, see holdRow) stays there until the products before it need the space.
// k < 1 draws everything smaller (Squeeze to fit).
export function placeRow(secs, run, i, widthOf, k = 1) {
  const out = {}, cap = rowCap(secs, run);
  const off = si => { const v = (secs[si].shelves[i].blocks[0] || {}).at; return v === 1 ? 0 : v; }; // 1: saved on 2026-12-29, meant the left edge
  const pinned = si => off(si) != null;
  let at = 0, end = 0;
  run.forEach(si => {
    const len = lenOf(secs[si].shelves[i], widthOf) * k, gap = at - end;
    const x = gap > 0 && end > 0 && !pinned(si) && gap < secs[si].w * CLOSE ? end : Math.max(at + (off(si) || 0), end);
    out[si] = { sec: at, x, len };
    if (len) end = x + len;
    at += secs[si].w;
  });
  let limit = cap;
  if (rowUsed(secs, run, i, widthOf) * k <= cap + .01) run.slice().reverse().forEach(si => {
    const p = out[si]; if (!p.len) return;
    p.x = Math.max(0, Math.min(p.x, limit - p.len)); limit = p.x;
  });
  // Moving toward the start can leave a gap open somewhere inside a section: close it, the free space goes to the end.
  end = 0;
  run.forEach(si => { const p = out[si]; if (!p.len) return; if (end && !pinned(si) && (p.x < p.sec || p.x - end < secs[si].w * CLOSE)) p.x = end; end = p.x + p.len; });
  return out;
}

// Call before a change on shelf i, and what it returns after: every section's products start where they did before the change.
export function holdRow(secs, run, i, widthOf, k = 1) {
  const was = placeRow(secs, run, i, widthOf, k), had = run.filter(si => secs[si].shelves[i].blocks.length);
  return () => run.forEach(si => {
    const l = secs[si].shelves[i].blocks;
    l.forEach(b => { delete b.at; });
    if (l.length) l[0].at = had.includes(si) ? Math.round((was[si].x - was[si].sec) * 100) / 100 : 0;
  });
}

// How full one side is, in %, and how full each section looks: products count where they stand.
export function flowFill(secs, widthOf) {
  let used = 0, cap = 0;
  runsOf(secs).forEach(run => { const c = rowCap(secs, run); secs[run[0]].shelves.forEach((sh, i) => { used += Math.min(c, rowUsed(secs, run, i, widthOf)); cap += c; }); });
  return { used, cap };
}
export function coverOf(secs, widthOf) {
  const used = secs.map(() => 0);
  runsOf(secs).forEach(run => secs[run[0]].shelves.forEach((sh, i) => {
    const row = Object.values(placeRow(secs, run, i, widthOf));
    row.forEach(p => run.forEach((si, n) => { const a = row[n].sec; used[si] += Math.max(0, Math.min(a + secs[si].w, p.x + p.len) - Math.max(a, p.x)); }));
  }));
  return used.map((u, si) => Math.round(100 * u / (secs[si].w * secs[si].shelves.length)));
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
