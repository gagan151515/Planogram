/**
 * Endcap feed for the Planogram website.
 *
 * Runs under YOUR Google account, so the Weekly Specials Form and the LBoss file stay restricted.
 * It sends the website only the rows marked "End Cap" (theme, dates, PLU, brand, description, size)
 * and each item's photo link from the LBoss file. Costs, margins and sales are never sent.
 *
 * Set up once (about 5 minutes):
 *  1. Go to script.google.com → New project. Paste this whole file over the sample code.
 *  2. Fill in FORM_ID, LBOSS_ID and KEY below (KEY = any long password you make up).
 *  3. Deploy → New deployment → type "Web app". Execute as: Me. Who has access: Anyone. Deploy.
 *     Allow the access Google asks for (it is your own script reading your own sheets).
 *  4. Copy the Web app URL. In the Planogram site: Endcap → Import from Google Sheet → Connect,
 *     paste the URL and the KEY.
 * After editing this script later: Deploy → Manage deployments → edit → Version: New version.
 */
const FORM_ID = 'PASTE_WEEKLY_SPECIALS_FORM_ID';   // from the sheet's link: /spreadsheets/d/<this part>/edit
const FORM_TAB = 'Weekly Specials Form';
const LBOSS_ID = 'PASTE_LBOSS_FILE_ID';            // "LBoss Field Update Template_All Stores Combined"
const LBOSS_TAB = 'Template';
const KEY = 'PASTE_A_LONG_PASSWORD';
const IMAGE_HOST = 'http://34.60.102.122:8080/';   // where column V's image links point

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (!KEY || p.key !== KEY) return out({ error: 'Wrong key. Check the key saved in the Planogram site.' });
  try {
    if (p.action === 'img') return out({ imgs: images(String(p.u || '').split('|')) });
    return out({ at: new Date().toISOString(), rows: endcapRows() });
  } catch (err) {
    return out({ error: String(err && err.message || err) });
  }
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

const digits = s => String(s || '').replace(/\D/g, '').replace(/^0+/, '');
const plus = s => String(s || '').split(/[\/\n,;]+/).map(digits).filter(Boolean);

function endcapRows() {
  const sh = SpreadsheetApp.openById(FORM_ID).getSheetByName(FORM_TAB);
  const vals = sh.getDataRange().getDisplayValues();
  const head = vals[0].map(h => String(h).replace(/\s+/g, ' ').trim().toLowerCase());
  const col = (re, fallback) => { const i = head.findIndex(h => re.test(h)); return i >= 0 ? i : fallback; };
  const C = {
    theme: col(/^main theme/, 2), sub: col(/^sub theme/, 3), start: col(/^promo start/, 4), end: col(/^promo end/, 5),
    plu: col(/store plu/, 13), brand: col(/^brand/, 14), desc: col(/item description/, 15), size: col(/^size/, 16),
    ad: col(/ad special application/, 30),
  };
  const rows = [];
  for (let i = 1; i < vals.length; i++) {
    const r = vals[i];
    if (!/end\s*-?\s*cap/i.test(r[C.ad])) continue;
    rows.push({ row: i + 1, theme: r[C.theme], sub: r[C.sub], start: r[C.start], end: r[C.end], plu: r[C.plu], brand: r[C.brand], desc: r[C.desc], size: r[C.size], ad: r[C.ad] });
  }
  // Photo links from the LBoss file: PLU in column B, full description T, size U, image link V.
  // PLUs are matched without leading zeros, and also without a missing/extra check digit.
  const want = new Set();
  rows.forEach(r => plus(r.plu).forEach(x => { want.add(x); want.add(x.slice(0, -1)); }));
  const lb = SpreadsheetApp.openById(LBOSS_ID).getSheetByName(LBOSS_TAB);
  const n = lb.getLastRow() - 4;
  const found = {}, short = {};
  if (n > 0) {
    const b = lb.getRange(5, 2, n, 1).getDisplayValues();
    const tuv = lb.getRange(5, 20, n, 3).getDisplayValues();
    for (let i = 0; i < n; i++) {
      const d = digits(b[i][0]);
      if (!d || !tuv[i][2]) continue;
      const hit = { img: tuv[i][2], lbDesc: tuv[i][0], lbSize: tuv[i][1] };
      if (want.has(d) && !found[d]) found[d] = hit;
      const s = d.slice(0, -1);
      if (want.has(s) && !short[s]) short[s] = hit;
    }
  }
  rows.forEach(r => {
    for (const x of plus(r.plu)) {
      const hit = found[x] || short[x] || found[x.slice(0, -1)];
      if (hit) { Object.assign(r, hit); break; }
    }
  });
  return rows;
}

// Photos as data URLs (the image server is http, the website is https). Only from IMAGE_HOST.
function images(urls) {
  const cache = CacheService.getScriptCache();
  const res = {};
  urls.slice(0, 8).forEach(u => {
    if (!u || u.indexOf(IMAGE_HOST) !== 0) return;
    const hit = cache.get(u);
    if (hit) { res[u] = hit; return; }
    try {
      const r = UrlFetchApp.fetch(u, { muteHttpExceptions: true });
      if (r.getResponseCode() !== 200) return;
      const blob = r.getBlob();
      const d = 'data:' + (blob.getContentType() || 'image/png') + ';base64,' + Utilities.base64Encode(blob.getBytes());
      res[u] = d;
      if (d.length < 95000) cache.put(u, d, 21600);
    } catch (err) { /* no photo for this one */ }
  });
  return res;
}
