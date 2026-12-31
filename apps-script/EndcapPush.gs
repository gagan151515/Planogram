/**
 * Sends the Weekly Specials Form's End Cap rows to the Planogram website, within a minute of any change.
 *
 * Runs under YOUR Google account, so the form and the LBoss file stay restricted. It sends only the
 * rows marked "End Cap" (theme, dates, vendor name, PLU, brand, description, size) and each item's LBoss photo link.
 * Costs, margins and sales are never sent. Nothing to deploy, no web address, no key on the site.
 *
 * Set up once:
 *  1. In Supabase → SQL Editor, run supabase/endcap-feed.sql and supabase/endcap-mail.sql
 *     (with the same SECRET as below).
 *  2. Go to script.google.com → New project. Paste this whole file over the sample code. Save.
 *  3. At the top pick the function "setup" and click Run. Allow the access Google asks for
 *     (your own script reading your own sheets and sending to your site).
 *  That's it: it sends now, then checks the form every minute and sends when it changed. Click Run on "push" any time to send straight away.
 *
 * It also emails endcaps: when you press Send on the endcap screen, the site queues the email and this
 * script sends it from your Google account (to the addresses below) within about a minute.
 */
const FORM_ID = 'PASTE_WEEKLY_SPECIALS_FORM_ID';
const FORM_TAB = 'Weekly Specials Form';
const LBOSS_ID = 'PASTE_LBOSS_FILE_ID';
const LBOSS_TAB = 'Template';
const SUPABASE_URL = 'https://hojyzutsmhscztuwxmdv.supabase.co';
const SUPABASE_KEY = 'sb_publishable_yAdkkiCHlY-DygdejxDh_g_CKmoKbXZ'; // public key, same as the website's
const SECRET = 'PASTE_THE_SECRET_FROM_THE_SQL';

// Who gets the endcap email. The site sends only these short names, never addresses.
const EMAILS = {
  s1: 'PASTE_EMAIL', // LFM Coquitlam (Austin)
  s2: 'PASTE_EMAIL', // LFM Burnaby (Kingsway)
  s3: 'PASTE_EMAIL', // LFM Pitt Meadows
  s4: 'PASTE_EMAIL', // LFM Maple Ridge (207 St)
  s5: 'PASTE_EMAIL', // LFM Maple Ridge (Lougheed)
  s6: 'PASTE_EMAIL', // LFM Richmond (Lansdowne)
  ho: 'PASTE_EMAIL', // Head Office
};

function setup() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'push').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('push').timeBased().everyMinutes(1).create();
  push(true);
}

function push(force) {
  try { sendMail(); } catch (e) { Logger.log('Email: ' + e.message); }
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
    vendor: col(/^vendor name/, 9), plu: col(/store plu/, 13), brand: col(/^brand/, 14), desc: col(/item description/, 15), size: col(/^size/, 16),
    ad: col(/ad special application/, 30),
  };
  const rows = [];
  for (let i = 1; i < vals.length; i++) {
    const r = vals[i];
    if (!/end\s*-?\s*cap/i.test(r[C.ad])) continue;
    rows.push({ row: i + 1, theme: r[C.theme], sub: r[C.sub], start: r[C.start], end: r[C.end], vendor: r[C.vendor], plu: r[C.plu], brand: r[C.brand], desc: r[C.desc], size: r[C.size], ad: r[C.ad] });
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


// ---------- endcap emails ----------
function rpc(name, body) {
  const r = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/' + name, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: SUPABASE_KEY }, payload: JSON.stringify(Object.assign({ p_secret: SECRET }, body)),
  });
  if (r.getResponseCode() >= 300) throw new Error(name + ' answered ' + r.getResponseCode() + ': ' + r.getContentText());
  return JSON.parse(r.getContentText() || 'null');
}

function sendMail() {
  const jobs = rpc('take_endcap_mail', {}) || [];
  jobs.forEach(job => {
    const m = job.data;
    try {
      const me = Session.getEffectiveUser().getEmail();
      const to = m.test ? [me] : (m.to || []).map(k => EMAILS[k]).filter(e => e && e.indexOf('@') > 0);
      if (!to.length) throw new Error('No email address for ' + (m.to || []).join(', '));
      const plan = m.kind === 'planogram';
      const pic = Utilities.newBlob(Utilities.base64Decode(plan ? m.image.jpg : m.image), 'image/jpeg', 'endcap.jpg');
      MailApp.sendEmail({
        to: to.join(','), subject: m.subject, name: 'Planogram',
        htmlBody: plan ? planHtml(m) : mailHtml(m), inlineImages: { endcap: pic },
        attachments: [pic.copyBlob().setName(safeName(m.title) + '.jpg'), plan ? Utilities.newBlob(Utilities.base64Decode(m.image.pdf), 'application/pdf', safeName(m.title) + '.pdf') : endcapPdf(m)],
      });
      rpc('done_endcap_mail', { p_id: job.id, p_status: 'sent', p_note: to.length + ' address' + (to.length === 1 ? '' : 'es') });
    } catch (e) {
      rpc('done_endcap_mail', { p_id: job.id, p_status: 'failed', p_note: e.message });
    }
  });
}

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const safeName = s => String(s || 'Endcap').replace(/[^\w\- ]+/g, '').trim() || 'Endcap';
const day = iso => { const d = new Date(iso + 'T12:00:00'); return isNaN(d) ? (iso || '') : Utilities.formatDate(d, Session.getScriptTimeZone(), 'MMM d, yyyy'); };

function mailHtml(m) {
  const rows = (m.items || []).map(it => '<tr><td>' + it.endcap + '</td><td>' + it.shelf + '</td><td>' + esc(it.brand) + '</td><td>' + esc(it.name) + '</td><td>' + esc(it.size) + '</td><td>' + esc(it.plu) + '</td><td>' + it.f + (it.s > 1 ? ' × ' + it.s + ' high' : '') + '</td><td>' + esc(it.vendor) + '</td></tr>').join('');
  return '<div style="font-family:Arial,sans-serif;color:#2a1f1c">'
    + (m.test ? '<p style="background:#fff3cd;padding:8px 12px;border-radius:6px"><b>Test:</b> only you got this.</p>' : '')
    + '<h2 style="margin:0 0 4px">' + esc(m.title) + '</h2>'
    + '<p style="margin:0 0 14px;color:#6b5f5a">Runs ' + day(m.from) + ' – ' + day(m.until) + '. Please set up both endcaps as shown.</p>'
    + '<img src="cid:endcap" alt="Both endcaps" style="max-width:100%;border:1px solid #eee;border-radius:8px">'
    + '<h3 style="margin:18px 0 6px">Items (shelf 1 is the top)</h3>'
    + '<table cellpadding="6" style="border-collapse:collapse;font-size:13px" border="1" bordercolor="#e5ddd5"><tr style="background:#f6f3ee"><th>Endcap</th><th>Shelf</th><th>Brand</th><th>Item</th><th>Size</th><th>PLU</th><th>Facings</th><th>Vendor name</th></tr>' + rows + '</table>'
    + '<p style="color:#8a7f7a;font-size:12px;margin-top:16px">Sent from the Planogram site.</p></div>';
}

// A store planogram: the site makes the PDF itself, so the store gets the file that was previewed.
function planHtml(m) {
  const c = m.counts;
  return '<div style="font-family:Arial,sans-serif;color:#2a1f1c">'
    + '<h2 style="margin:0 0 4px">' + esc(m.title) + '</h2>'
    + '<p style="margin:0 0 14px;color:#6b5f5a">Please set up these shelves as shown' + (m.by ? ' by ' + day(m.by) : '') + '. The attached PDF has every section close up and the item lists.</p>'
    + '<img src="cid:endcap" alt="The planogram" style="max-width:100%;border:1px solid #eee;border-radius:8px">'
    + '<p><b>' + c.listed + '</b> listed items &nbsp;·&nbsp; <b>' + c.fresh + '</b> new listings' + (c.off ? ' &nbsp;·&nbsp; <b>' + c.off + '</b> delisted items' : '') + '</p>'
    + '<p style="color:#8a7f7a;font-size:12px;margin-top:16px">Sent from the Planogram site.</p></div>';
}

// A printable PDF: page 1 is the picture of both endcaps, then the item list.
function endcapPdf(m) {
  const html = '<html><head><style>body{font-family:Arial,sans-serif;color:#2a1f1c;margin:0}h2{margin:0 0 4px}p{margin:0 0 10px;color:#6b5f5a}'
    + 'table{border-collapse:collapse;font-size:11px;width:100%}td,th{border:1px solid #e5ddd5;padding:4px 6px;text-align:left}th{background:#f6f3ee}</style></head><body>'
    + '<h2>' + esc(m.title) + '</h2><p>Runs ' + day(m.from) + ' – ' + day(m.until) + '</p>'
    + '<img src="data:image/jpeg;base64,' + m.image + '" style="width:100%">'
    + '<div style="page-break-before:always"></div><h2>Items</h2><p>Shelf 1 is the top shelf.</p>'
    + '<table><tr><th>Endcap</th><th>Shelf</th><th>Brand</th><th>Item</th><th>Size</th><th>PLU</th><th>Facings</th><th>Vendor name</th></tr>'
    + (m.items || []).map(it => '<tr><td>' + it.endcap + '</td><td>' + it.shelf + '</td><td>' + esc(it.brand) + '</td><td>' + esc(it.name) + '</td><td>' + esc(it.size) + '</td><td>' + esc(it.plu) + '</td><td>' + it.f + (it.s > 1 ? ' × ' + it.s + ' high' : '') + '</td><td>' + esc(it.vendor) + '</td></tr>').join('')
    + '</table></body></html>';
  return Utilities.newBlob(html, 'text/html', 'endcap.html').getAs('application/pdf').setName(safeName(m.title) + '.pdf');
}
