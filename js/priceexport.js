import { loadTemplate } from './pricestore.js';
import { ST as SHOPS, BRANCH } from './pricecalc.js';

// Builds the Excel download from the team's original workbook (the 'template' row of price_settings
// holds that workbook's own XML parts), so its sheets, colours, widths and formulas stay as they were.
// Only prices, matches, dates and saved results change, and one "Website view" sheet is added.
const buildParts = (() => {
  const STORES = [
    { k: 'ss', n: 'Superstore', c: ['L', 'M', 'N', 'O', 'P', 'Q'], rep: 'E', web: 'E' },
    { k: 'wm', n: 'Walmart', c: ['R', 'S', 'T', 'U', 'V', 'W'], rep: 'F', web: 'F' },
    { k: 'tt', n: 'T&T', c: ['X', 'Y', 'Z', 'AA', 'AB', 'AC'], rep: 'G', web: 'G' },
    { k: 'ps', n: 'PriceSmart', c: ['AD', 'AE', 'AF', 'AG', 'AH', 'AI'], rep: 'H', web: 'H' },
    { k: 'so', n: 'Save-On-Foods', c: ['AR', 'AS', 'AT', 'AU', 'AV', 'AW'], rep: 'L', web: 'I' }
  ];
  const x = s => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const unx = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  // Excel reports a file as damaged when a link target isn't a valid address
  const safeUrl = u => { try { const h = new URL(u); return h.protocol === 'https:' ? h.href : '' } catch { return '' } };
  const colNo = c => [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

  // One worksheet's rows, editable cell by cell. Untouched cells keep their exact XML.
  function openSheet(xml) {
    const a = xml.indexOf('<sheetData>') + 11, b = xml.indexOf('</sheetData>');
    const rows = new Map();
    for (const m of xml.slice(a, b).matchAll(/<row r="(\d+)"([^>]*)>([\s\S]*?)<\/row>/g)) {
      const cells = new Map();
      for (const c of m[3].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) cells.set(c[1], { attrs: c[2], body: c[3] || '', raw: c[0] });
      rows.set(+m[1], { attrs: m[2], cells });
    }
    const style = cell => cell && (/ s="(\d+)"/.exec(cell.attrs) || [])[1];
    return {
      cell: (col, r) => rows.get(r)?.cells.get(col),
      // Sets a value. A formula in the cell stays, with v as its saved result.
      set(col, r, v, s) {
        const cells = rows.get(r).cells, old = cells.get(col);
        const st = s ?? style(old), f = old ? (/<f[\s\S]*?<\/f>|<f[^>]*\/>/.exec(old.body) || [''])[0] : '';
        const cm = old ? (/ cm="\d+"/.exec(old.attrs) || [''])[0] : '';
        const head = `<c r="${col}${r}"${st != null ? ` s="${st}"` : ''}${cm}`;
        const num = typeof v === 'number' && isFinite(v);
        let raw;
        if (f) raw = num ? `${head}>${f}<v>${v}</v></c>` : `${head} t="str">${f}<v>${x(v)}</v></c>`;
        else if (num) raw = `${head}><v>${v}</v></c>`;
        else if (v == null || v === '') raw = `${head}/>`;
        else raw = `${head} t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
        cells.set(col, { attrs: `${st != null ? ` s="${st}"` : ''}${cm}`, body: f, raw });
      },
      xml() {
        const out = [...rows].map(([r, o]) => `<row r="${r}"${o.attrs}>${[...o.cells].sort((p, q) => colNo(p[0]) - colNo(q[0])).map(c => c[1].raw).join('')}</row>`).join('');
        return xml.slice(0, a) + out + xml.slice(b);
      }
    };
  }

  // Appends entries to a counted list in styles.xml and returns the first new index.
  function append(o, tag, list) {
    const re = new RegExp(`<${tag} count="(\\d+)">([\\s\\S]*?)</${tag}>`), m = re.exec(o.s);
    o.s = o.s.replace(re, () => `<${tag} count="${+m[1] + list.length}">${m[2]}${list.join('')}</${tag}>`);
    return +m[1];
  }

  // Items added on the website are not in the workbook: give each a copy of its last row, with the item's own details,
  // and stretch the ranges (counts, colours, dropdowns, the table) over them.
  function addRows(P, items) {
    const A = 'xl/worksheets/sheet2.xml', B = 'xl/worksheets/sheet1.xml', T = 'xl/tables/table1.xml';
    const last = Math.max(...[...P[A].matchAll(/<row r="(\d+)"/g)].map(r => +r[1])), rep = last + 3; // Report starts three rows lower
    const shared = [...P['xl/sharedStrings.xml'].matchAll(/<si>([\s\S]*?)<\/si>/g)].map(s => s[1].replace(/<[^>]+>/g, ''));
    const have = new Set([...P[A].matchAll(/<c r="A\d+"([^>]*)>[\s\S]*?<v>([^<]*)<\/v>/g)].map(c => String(+(/ t="s"/.test(c[1]) ? shared[+c[2]] : c[2]))));
    const more = items.map(x => x.it).filter(it => !have.has(it.plu)).sort((a, b) => +a.plu - +b.plu);
    if (!more.length) return;
    const row = (xml, n) => new RegExp(`<row r="${n}"[\\s\\S]*?</row>`).exec(xml)[0], a = row(P[A], last), b = row(P[B], rep);
    const at = (t, i) => t.replace(new RegExp(`([A-Z]|<row r=")(${last}|${rep})\\b`, 'g'), (_, c, n) => c + (+n + i));
    const longer = (t, n) => t.replace(new RegExp(`(:\\$?[A-Z]+\\$?)${n}\\b`, 'g'), `$1${n + more.length}`);
    P[A] = longer(P[A], last).replace('</sheetData>', () => more.map((_, i) => at(a, i + 1)).join('') + '</sheetData>');
    P[B] = longer(longer(P[B], rep), last).replace('</sheetData>', () => more.map((it, i) => at(b, i + 1).replace(/(<c r="A\d+"[^>]*><v>)[^<]*/, `$1${it.plu}`)).join('') + '</sheetData>');
    P[T] = longer(P[T], rep);
    const pc = openSheet(P[A]), rp = openSheet(P[B]);
    more.forEach((it, i) => {
      const n = last + 1 + i, R = n + 3, note = it.organic ? 'Yes' : 'No';
      const own = { A: it.plu.padStart(14, '0'), B: it.name, C: it.dept, D: note, E: it.compareBy, G: it.size, H: it.unit, I: it.estLb, J: null, K: it.estLb && it.unit === 'lb' && it.size === 1 ? 'Yes' : 'No', AN: null, AO: null, AP: null, AQ: null };
      for (const [c, v] of Object.entries(own)) pc.set(c, n, v);
      for (const s of STORES) { for (const c of s.c.slice(0, 5)) pc.set(c, n, null); pc.set(s.c[5], n, ''); }
      rp.set('B', R, it.name); rp.set('C', R, it.compareBy); rp.set('D', R, null);
    });
    P[A] = pc.xml(); P[B] = rp.xml();
  }

  // items: [{it, r}] with r = the page's own calculation; opt: {checkedText, comments, stale(date)}
  function buildParts(tpl, items, opt) {
    const P = { ...tpl };
    addRows(P, items);
    const shared = [...P['xl/sharedStrings.xml'].matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => unx([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join('')));
    const pc = openSheet(P['xl/worksheets/sheet2.xml']), rp = openSheet(P['xl/worksheets/sheet1.xml']);
    const text = c => { if (!c) return ''; const v = (/<v>([\s\S]*?)<\/v>/.exec(c.body) || /<t[^>]*>([\s\S]*?)<\/t>/.exec(c.body) || [])[1]; return v == null ? '' : / t="s"/.test(c.attrs) ? shared[+v] : unx(v) };
    const rowOf = new Map();
    for (let r = 2; pc.cell('A', r); r++) rowOf.set(String(+text(pc.cell('A', r))), r);

    // --- styles for the extra sheet, added after the workbook's own
    const S = { s: P['xl/styles.xml'] };
    const font = (sz, color, extra = '') => `<font>${extra}<sz val="${sz}"/>${color ? `<color rgb="FF${color}"/>` : ''}<name val="Arial"/><family val="2"/></font>`;
    const f0 = append(S, 'fonts', [font(20, '14161A'), font(10, '555B63'), font(10, '14161A'), font(10, '14161A', '<b/>'), font(18, '14161A'), font(10, '9AA0A6'), font(10, '0B5D63', '<u/>'), font(10, 'D10000', '<b/>')]);
    const fill = c => `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`;
    const l0 = append(S, 'fills', [fill('F3F5F5'), fill('FFFBE6')]);
    const line = (st, c) => `<border><left/><right/><top/><bottom style="${st}"><color rgb="FF${c}"/></bottom><diagonal/></border>`;
    const b0 = append(S, 'borders', [line('thin', 'D9DCDF'), line('medium', 'AEB4B9')]);
    // numFmts: the original has 164 to 166
    append(S, 'numFmts', ['<numFmt numFmtId="170" formatCode="$#,##0.00&quot; ≈&quot;"/>']);
    const xf = (n, f, l, b, h, wrap) => `<xf numFmtId="${n}" fontId="${f}" fillId="${l}" borderId="${b}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${h}" vertical="center"${wrap ? ' wrapText="1"' : ''}/></xf>`;
    const names = ['title', 'sub', 'strip', 'big', 'small', 'headL', 'headR', 'left', 'leftB', 'muted', 'ours', 'price', 'near', 'old', 'oldNear', 'gap', 'flag', 'note', 'link', 'at', 'headAt', 'headC'];
    const X0 = append(S, 'cellXfs', [
      xf(0, f0, 0, 0, 'left'), xf(0, f0 + 1, 0, 0, 'left'), xf(0, f0 + 2, l0, 0, 'left'), xf(0, f0 + 4, l0, 0, 'left'), xf(0, f0 + 1, l0, 0, 'left'),
      xf(0, f0 + 3, 0, b0 + 1, 'left'), xf(0, f0 + 3, 0, b0 + 1, 'right'), xf(0, f0 + 2, 0, b0, 'left'), xf(0, f0 + 3, 0, b0, 'left', 1), xf(0, f0 + 1, 0, b0, 'left', 1),
      xf(164, f0 + 2, l0 + 1, b0, 'right'), xf(164, f0 + 2, 0, b0, 'right'), xf(170, f0 + 2, 0, b0, 'right'), xf(164, f0 + 5, 0, b0, 'right'), xf(170, f0 + 5, 0, b0, 'right'),
      xf(165, f0 + 2, 0, b0, 'right'), xf(0, f0 + 3, 0, b0, 'center'), xf(0, f0 + 7, 0, b0, 'left', 1), xf(0, f0 + 6, 0, 0, 'left'),
      xf(0, f0 + 2, 0, b0, 'left" indent="1'), xf(0, f0 + 3, 0, b0 + 1, 'left" indent="1'), xf(0, f0 + 3, 0, b0 + 1, 'center')
    ]);
    const ST = Object.fromEntries(names.map((n, i) => [n, X0 + i]));
    const dx = (c, bg, b) => `<dxf><font>${b ? '<b/>' : ''}<color rgb="FF${c}"/></font>${bg ? `<fill><patternFill patternType="solid"><fgColor rgb="FF${bg}"/><bgColor rgb="FF${bg}"/></patternFill></fill>` : ''}</dxf>`;
    const D0 = append(S, 'dxfs', [dx('0B5D63', 'E2F0F0', 1), dx('A84B00', 'FDEEDF', 1), dx('555B63', 'F3F5F5', 1), dx('9AA0A6', '', 0)]);
    P['xl/styles.xml'] = S.s;

    // --- Price check and Report: the website's data in the original cells
    const links = [], count = { Cheapest: 0, Undercut: 0, Tied: 0, 'Not found': 0, 'No LFM price': 0 };
    let priced = 0; const used = [], where = sep => SHOPS.map(([k, n]) => `${n} ${BRANCH[k]}`).join(sep);
    const nOld = items.reduce((n, { it }) => n + STORES.filter(s => it.stores?.[s.k]?.storeShown && it.stores[s.k].price != null).length, 0);
    const older = nOld ? ` ${nOld} prices are still from the earlier stores: Match notes in Price check says which.` : '';
    for (const { it, r } of items) {
      const n = rowOf.get(it.plu); if (!n) continue;
      const R = n + 3; used.push({ it, r, R }); count[r.flag]++; if (r.lo != null) priced++;
      const changed = [];
      for (const s of STORES) {
        const d = it.stores?.[s.k], c = s.c;
        if (d && (d.at || d.manual || String(d.price ?? '') !== text(pc.cell(c[2], n)) || (d.product || '') !== text(pc.cell(c[0], n)))) {
          changed.push(s);
          pc.set(c[0], n, d.product || null); pc.set(c[1], n, d.listed || null); pc.set(c[2], n, d.price ?? null, 9);
          pc.set(c[3], n, d.price == null ? null : d.size); pc.set(c[4], n, d.price == null ? null : d.unit);
        }
        const url = safeUrl(d?.url);
        if (url && d.product) { links.push([c[0] + n, url]); pc.set(c[0], n, d.product, ST.link) }
        const v = r.c[s.k] ?? (d?.price != null && d.size && d.unit ? 'Check' : '');
        pc.set(c[5], n, v); rp.set(s.rep, R, v);
      }
      if (changed.length) {
        const keep = text(pc.cell('AO', n)).split(';').map(t => t.trim()).filter(t => t && !changed.some(s => t.startsWith(s.n + ':')));
        pc.set('AO', n, [...keep, ...changed.filter(s => it.stores[s.k].note).map(s => `${s.n}: ${it.stores[s.k].note}`)].join('; '));
        pc.set('AN', n, changed.map(s => it.stores[s.k].date).filter(Boolean).sort().pop() || it.checked || null);
      }
      const blank = it.ours == null && !text(rp.cell('D', R)), ours = it.ours ?? 'NA';
      if (!blank) { rp.set('D', R, ours); pc.set('F', n, ours); }
      pc.set('AJ', n, r.lo ?? ''); pc.set('AK', n, r.at || ''); pc.set('AL', n, r.gap ?? ''); pc.set('AM', n, r.flag);
      rp.set('I', R, r.flag); rp.set('J', R, r.gap ?? ''); rp.set('K', R, r.at || '');
    }
    rp.set('B', 2, used.length); rp.set('C', 2, priced); rp.set('D', 2, count.Cheapest); rp.set('E', 2, count.Undercut); rp.set('F', 2, count.Tied); rp.set('G', 2, count['Not found']);
    rp.set('B', 3, `Last checked ${opt.checkedText}. Stores: ${where('; ')}.${older} Blue product names in Price check open the product page.`);
    P['xl/worksheets/sheet1.xml'] = rp.xml();
    let px = pc.xml();
    if (links.length) {
      px = px.replace('</dataValidations>', () => `</dataValidations><hyperlinks>${links.map(([ref], i) => `<hyperlink ref="${ref}" r:id="rId${i + 1}"/>`).join('')}</hyperlinks>`)
        .replace('<worksheet ', '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ');
      P['xl/worksheets/_rels/sheet2.xml.rels'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${links.map(([, u], i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${x(u)}" TargetMode="External"/>`).join('')}</Relationships>`;
    }
    P['xl/worksheets/sheet2.xml'] = px;

    // --- Website view: the page's first screen, reading its numbers from Report
    used.sort((p, q) => +p.it.plu - +q.it.plu);
    const H = 8, last = H + used.length, rowsX = [];
    const T = (ref, v, s) => `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
    const N = (ref, v, s) => `<c r="${ref}" s="${s}"><v>${v}</v></c>`, E = (ref, s) => `<c r="${ref}" s="${s}"/>`;
    const F = (ref, f, v, s) => typeof v === 'number' ? `<c r="${ref}" s="${s}"><f>${x(f)}</f><v>${v}</v></c>` : `<c r="${ref}" s="${s}" t="str"><f>${x(f)}</f><v>${x(v)}</v></c>`;
    const row = (r, ht, cells) => rowsX.push(`<row r="${r}" ht="${ht}" customHeight="1">${cells.join('')}</row>`);
    const L = [...'ABCDEFGHIJKLM'];
    row(1, 32, [T('A1', 'LFM produce price check', ST.title)]);
    row(2, 18, [T('A2', "Competitor prices are compared on LFM's basis (per lb, each or pack size). Change LFM prices in the Report sheet and this sheet follows.", ST.sub)]);
    row(3, 20, L.map(c => c === 'A' ? T('A3', where('   |   '), ST.strip) : E(c + 3, ST.strip)));
    row(4, 20, [T('A4', `${used.length} items. Competitor prices last checked ${opt.checkedText}.${older}`, ST.sub)]);
    const tiles = [['A', 'B', 'Items', 'Report!B2', used.length], ['C', 'C', "We're cheapest", 'Report!D2', count.Cheapest], ['D', 'E', 'Undercut', 'Report!E2', count.Undercut], ['F', 'G', 'Tied', 'Report!F2', count.Tied], ['H', 'I', 'Not found', 'Report!G2', count['Not found']], ['J', 'K', 'No LFM price', `COUNTIF(Report!I5:I${Math.max(...rowOf.values()) + 3},"No LFM price")`, count['No LFM price']]];
    row(5, 28, tiles.flatMap(([a, b, , f, v]) => [F(a + 5, f, v, ST.big), ...(b !== a ? [E(b + 5, ST.big)] : [])]));
    row(6, 18, tiles.flatMap(([a, b, n]) => [T(a + 6, n, ST.small), ...(b !== a ? [E(b + 6, ST.small)] : [])]));
    row(7, 10, []);
    const heads = ['PLU', 'Item', 'Compare by', 'LFM', 'Superstore', 'Walmart', 'T&T', 'PriceSmart', 'Save-On-Foods', 'Gap vs lowest', 'Lowest at', 'Flag', 'Open comments'];
    row(H, 22, heads.map((h, i) => T(L[i] + H, h, i === 10 ? ST.headAt : i === 11 ? ST.headC : i > 2 && i < 10 ? ST.headR : ST.headL)));
    used.forEach(({ it, r, R }, i) => {
      const n = H + 1 + i;
      const price = s => {
        const d = it.stores?.[s.k], v = r.c[s.k], old = d && opt.stale(d.date);
        return F(s.web + n, `IF(Report!${s.rep}${R}="","not found",Report!${s.rep}${R})`, v ?? (d?.price != null ? 'Check' : 'not found'), ST[opt.near(d) && v != null ? (old ? 'oldNear' : 'near') : old && v != null ? 'old' : 'price']);
      };
      const cm = opt.comments(it.plu);
      row(n, it.name.length > 36 || cm.length > 45 ? 30 : 20, [
        N('A' + n, +it.plu, ST.left), T('B' + n, it.name + (it.organic && !/organic/i.test(it.name) ? ' (Organic)' : ''), ST.leftB), T('C' + n, it.compareBy, ST.muted),
        F('D' + n, `Report!D${R}`, it.ours ?? (text(rp.cell('D', R)) || 0), ST.ours), ...STORES.map(price),
        F('J' + n, `Report!J${R}`, r.gap ?? '', ST.gap), F('K' + n, `Report!K${R}`, r.at || '', ST.at), F('L' + n, `Report!I${R}`, r.flag, ST.flag),
        cm ? T('M' + n, '* ' + cm, ST.note) : E('M' + n, ST.left)
      ]);
    });
    const a = H + 1, widths = [14, 38, 30, 11, 12, 12, 12, 12, 14, 14, 13, 15, 36];
    const cf = (sq, i, p, f) => `<conditionalFormatting sqref="${sq}"><cfRule type="expression" dxfId="${D0 + i}" priority="${p}"><formula>${x(f)}</formula></cfRule></conditionalFormatting>`;
    P['xl/worksheets/sheet6.xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><tabColor rgb="FF0B5D63"/><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="${H}" topLeftCell="A${a}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rowsX.join('')}</sheetData><autoFilter ref="A${H}:M${last}"/><mergeCells count="10">${tiles.filter(t => t[0] !== t[1]).flatMap(t => [5, 6].map(n => `<mergeCell ref="${t[0]}${n}:${t[1]}${n}"/>`)).join('')}</mergeCells>`
      + cf(`E${a}:I${last}`, 0, 1, `AND(ISNUMBER(E${a}),E${a}=MIN($E${a}:$I${a}))`) + cf(`E${a}:I${last}`, 3, 2, `ISTEXT(E${a})`)
      + cf(`L${a}:L${last}`, 0, 3, `$L${a}="Cheapest"`) + cf(`L${a}:L${last}`, 1, 4, `$L${a}="Undercut"`) + cf(`L${a}:L${last}`, 2, 5, `OR($L${a}="Tied",$L${a}="Not found",$L${a}="No LFM price")`)
      + '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
    P['[Content_Types].xml'] = P['[Content_Types].xml'].replace('</Types>', '<Override PartName="/xl/worksheets/sheet6.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
    P['xl/_rels/workbook.xml.rels'] = P['xl/_rels/workbook.xml.rels'].replace('</Relationships>', '<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet6.xml"/></Relationships>');
    P['xl/workbook.xml'] = P['xl/workbook.xml'].replace('</sheets>', `<sheet name="Website view" sheetId="6" r:id="rId9"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="5" hidden="1">'Website view'!$A$${H}:$M$${last}</definedName></definedNames>`);
    return P;
  }
  return buildParts;
})();

export async function priceWorkbook(rows, opt) {
  if (!window.JSZip) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'js/vendor/jszip.min.js'; s.onload = ok; s.onerror = () => no(new Error('The Excel builder did not load.')); document.head.appendChild(s); });
  const zip = new window.JSZip();
  for (const [name, text] of Object.entries(buildParts(await loadTemplate(), rows, opt))) zip.file(name, text, { createFolders: false });
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
