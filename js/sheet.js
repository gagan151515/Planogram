// Reading ad-sheet rows (Google Sheet link or pasted rows) and matching them to products.

// CSV or tab-separated (pasting from Google Sheets gives tabs).
export function parseCSV(text) {
  text = String(text || '').replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, ''); // keep tabs at the start: they are empty first columns
  if (!text.trim()) return [];
  const sep = text.includes('\t') ? '\t' : ',';
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"' && cell === '') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  row.push(cell); rows.push(row);
  return rows.map(r => r.map(c => c.trim())).filter(r => r.some(Boolean));
}

// https://docs.google.com/spreadsheets/d/<id>/edit#gid=<gid>  ->  CSV export URL (CORS-enabled gviz endpoint)
export function sheetCsvUrl(url) {
  const m = String(url || '').match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!m) return null;
  const gid = (String(url).match(/[#&?]gid=(\d+)/) || [])[1];
  return `https://docs.google.com/spreadsheets/d/${m[1]}/gviz/tq?tqx=out:csv${gid ? '&gid=' + gid : ''}`;
}

export function guessCol(cols, patterns) {
  for (const re of patterns) { const c = cols.find(x => re.test(x)); if (c) return c; }
  return '';
}

const norm = s => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const tokens = s => new Set(norm(s).split(' ').filter(t => t.length > 1));

// Match a sheet row to a product: exact product id in any cell, exact name, or best word overlap.
export function matchProduct(name, brand, row, P) {
  for (const c of row) if (P[c.trim()]) return c.trim();
  const n = norm(name);
  let best = null, score = 0;
  const want = tokens(name + ' ' + brand);
  for (const id in P) {
    const pn = norm(P[id].name);
    if (pn === n) return id;
    const have = tokens(P[id].name + ' ' + P[id].brand);
    let hit = 0; want.forEach(t => { if (have.has(t)) hit++; });
    const s = hit / Math.max(want.size, have.size);
    if (s > score) { score = s; best = id; }
  }
  return score >= .6 ? best : null;
}

// Sample rows so the import can be tried before the real sheet is connected.
export function sampleRows(ids, P) {
  const rows = [['Item', 'Brand', 'Ad type', 'Price']];
  const pick = ids.filter((_, i) => i % 3 === 0).slice(0, 48);
  pick.forEach((id, i) => rows.push([P[id].name, P[id].brand, ['Flyer', 'Endcap', 'Flyer + Endcap', 'Flyer'][i % 4], '$' + (2 + (i * 37 % 900) / 100).toFixed(2)]));
  return rows;
}
