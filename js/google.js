// "Connect Google Drive": read the Weekly Specials Form and the LBoss file straight from Google Sheets,
// signed in with the planner's own Google account. Nothing is shared publicly and no key is needed.
// Needs GOOGLE_CLIENT_ID in config.js (a Google Cloud OAuth client for this website).
import { GOOGLE_CLIENT_ID, FORM_SHEET_ID, LBOSS_SHEET_ID } from './config.js';

const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
export const googleOn = () => !!GOOGLE_CLIENT_ID;
export const googleSignedIn = () => !!token && Date.now() < tokenUntil;
export const preloadGoogle = () => { if (GOOGLE_CLIENT_ID) loadGsi().catch(() => {}); };
let gsi = null, token = null, tokenUntil = 0, lboss = null;

function loadGsi() {
  if (gsi) return gsi;
  gsi = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = () => res(window.google);
    s.onerror = () => { gsi = null; rej(new Error('Google sign-in did not load')); };
    document.head.appendChild(s);
  });
  return gsi;
}

// A Google sign-in popup the first time; after that Google answers without asking for about an hour.
export async function googleToken(hint) {
  if (token && Date.now() < tokenUntil) return token;
  const g = await loadGsi();
  return new Promise((res, rej) => {
    const c = g.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID, scope: SCOPE, hint: hint || undefined,
      callback: r => {
        if (r.error) { rej(new Error(r.error_description || r.error)); return; }
        token = r.access_token; tokenUntil = Date.now() + (r.expires_in - 60) * 1000; res(token);
      },
      error_callback: e => rej(new Error(e && e.type === 'popup_closed' ? 'the Google sign-in window was closed' : (e && e.message) || 'Google sign-in failed')),
    });
    c.requestAccessToken({ prompt: token ? '' : undefined });
  });
}

async function values(id, ranges) {
  const t = await googleToken();
  const u = new URL(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values:batchGet`);
  ranges.forEach(r => u.searchParams.append('ranges', r));
  u.searchParams.set('valueRenderOption', 'FORMATTED_VALUE');
  const r = await fetch(u, { headers: { Authorization: 'Bearer ' + t } });
  if (r.status === 401) { token = null; throw new Error('Google sign-in ran out. Try again'); }
  if (r.status === 403 || r.status === 404) throw new Error('this Google account cannot open the sheet. Sign in with the account that can see the Weekly Specials Form');
  if (!r.ok) throw new Error('Google Sheets answered ' + r.status);
  return (await r.json()).valueRanges.map(v => v.values || []);
}

const digits = s => String(s || '').replace(/\D/g, '').replace(/^0+/, '');
const plus = s => String(s || '').split(/[\/\n,;]+/).map(digits).filter(Boolean);

// Same rows as apps-script/EndcapFeed.gs returns.
export async function googleFeed(ids = {}) {
  const formId = ids.form || FORM_SHEET_ID, lbId = ids.lboss || LBOSS_SHEET_ID;
  const [vals] = await values(formId, ["'Weekly Specials Form'!A1:AL"]);
  const head = (vals[0] || []).map(h => String(h).replace(/\s+/g, ' ').trim().toLowerCase());
  const col = (re, fb) => { const i = head.findIndex(h => re.test(h)); return i >= 0 ? i : fb; };
  const C = { theme: col(/^main theme/, 2), sub: col(/^sub theme/, 3), start: col(/^promo start/, 4), end: col(/^promo end/, 5), plu: col(/store plu/, 13), brand: col(/^brand/, 14), desc: col(/item description/, 15), size: col(/^size/, 16), ad: col(/ad special application/, 30) };
  const rows = [];
  for (let i = 1; i < vals.length; i++) {
    const r = vals[i];
    if (!/end\s*-?\s*cap/i.test(r[C.ad] || '')) continue;
    rows.push({ row: i + 1, theme: r[C.theme] || '', sub: r[C.sub] || '', start: r[C.start] || '', end: r[C.end] || '', plu: r[C.plu] || '', brand: r[C.brand] || '', desc: r[C.desc] || '', size: r[C.size] || '', ad: r[C.ad] || '' });
  }
  // LBoss: PLU (B), full description (T), size (U), image link (V). Read once per visit; it is a big sheet.
  if (lbId) {
    try {
      if (!lboss) {
        const [b, tuv] = await values(lbId, ["'Template'!B5:B", "'Template'!T5:V"]);
        lboss = { found: {}, short: {} };
        b.forEach((x, i) => {
          const d = digits(x[0]), t = tuv[i] || [];
          if (!d || !t[2]) return;
          const hit = { img: t[2], lbDesc: t[0] || '', lbSize: t[1] || '' };
          lboss.found[d] = lboss.found[d] || hit;
          const s = d.slice(0, -1); lboss.short[s] = lboss.short[s] || hit;
        });
      }
      rows.forEach(r => { for (const x of plus(r.plu)) { const hit = lboss.found[x] || lboss.short[x] || lboss.found[x.slice(0, -1)]; if (hit) { Object.assign(r, hit); break; } } });
    } catch (e) { console.warn('LBoss file not read', e); }
  }
  return rows;
}
