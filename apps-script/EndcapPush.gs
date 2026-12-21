/**
 * Sends the Weekly Specials Form's End Cap rows to the Planogram website, within a minute of any change.
 *
 * Runs under YOUR Google account, so the form and the LBoss file stay restricted. It sends only the
 * rows marked "End Cap" (theme, dates, PLU, brand, description, size) and each item's LBoss photo link.
 * Costs, margins and sales are never sent. Nothing to deploy, no web address, no key on the site.
 *
 * Set up once:
 *  1. In Supabase → SQL Editor, run supabase/endcap-feed.sql (with the same SECRET as below).
 *  2. Go to script.google.com → New project. Paste this whole file over the sample code. Save.
 *  3. At the top pick the function "setup" and click Run. Allow the access Google asks for
 *     (your own script reading your own sheets and sending to your site).
 *  That's it: it sends now, then checks the form every minute and sends when it changed. Click Run on "push" any time to send straight away.
 */
const FORM_ID = 'PASTE_WEEKLY_SPECIALS_FORM_ID';
const FORM_TAB = 'Weekly Specials Form';
const LBOSS_ID = 'PASTE_LBOSS_FILE_ID';
const LBOSS_TAB = 'Template';
const SUPABASE_URL = 'https://hojyzutsmhscztuwxmdv.supabase.co';
const SUPABASE_KEY = 'sb_publishable_yAdkkiCHlY-DygdejxDh_g_CKmoKbXZ'; // public key, same as the website's
const SECRET = 'PASTE_THE_SECRET_FROM_THE_SQL';

function setup() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('push').timeBased().everyMinutes(1).create();
  push(true);
}

function push(force) {
  const props = PropertiesService.getScriptProperties();
  // Cheap check every minute: only read the form when it was edited since the last look
  // (and at least every 6 hours, so the site knows the link still works and LBoss photos stay fresh).
  const edited = String(DriveApp.getFileById(FORM_ID).getLastUpdated().getTime());
  const stale = Date.now() - Number(props.getProperty('sent') || 0) >= 6 * 3600e3;
  if (force !== true && !stale && props.getProperty('edited') === edited) return;
  props.setProperty('edited', edited);
  const rows = endcapRows();
  const json = JSON.stringify(rows);
  const hash = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, json));
  // only when something changed (and at least every 6 hours, so the site knows the link still works)
  if (force !== true && props.getProperty('hash') === hash && Date.now() - Number(props.getProperty('sent') || 0) < 6 * 3600e3) return;
  const r = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/push_endcap_feed', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: SUPABASE_KEY },
    payload: JSON.stringify({ p_secret: SECRET, p_feed: { at: new Date().toISOString(), rows: rows } }),
  });
  if (r.getResponseCode() >= 300) throw new Error('The Planogram site answered ' + r.getResponseCode() + ': ' + r.getContentText());
  props.setProperties({ hash: hash, sent: String(Date.now()) });
  Logger.log('Sent ' + rows.length + ' End Cap rows to the Planogram site.');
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

