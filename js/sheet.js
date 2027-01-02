// Reading rows pasted from a sheet.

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
