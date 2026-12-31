// Where the price check keeps its data: its own Supabase tables (supabase/price-check.sql), apart from planogram_docs.
import { client, remote, userEmail } from './storage.js';

export const me = () => userEmail().toLowerCase();
export const nameOf = by => (by === me() ? 'You' : by === 'schedule' ? 'the weekly schedule' : String(by || 'someone').split('@')[0]);
const table = name => client().from('price_' + name);
const got = ({ data, error }) => { if (error) throw error; return data; };

let last = null; // the newest change this page has seen
async function changed() {
  // A little overlap, so a save that finished late is not missed
  const q = table('items').select('plu,data,updated_at').order('updated_at');
  const rows = got(await (last ? q.gte('updated_at', new Date(Date.parse(last) - 1e4).toISOString()) : q));
  if (rows.length) last = rows[rows.length - 1].updated_at;
  return rows.map(r => ({ ...r.data, plu: r.plu }));
}
// { items: the ones that changed since last time (all of them at first), comments, plan }
export async function loadPrices() {
  if (!remote) throw new Error('Prices are only kept in the shared database.');
  const [items, comments, plan] = await Promise.all([changed(), table('comments').select('id,plu,field,text,by:by_email,at').order('at').then(got), table('settings').select('data').eq('id', 'plan').maybeSingle().then(got)]);
  return { items, comments, plan: plan ? plan.data : { on: false, days: [1], time: '07:00', stores: ['ss', 'wm', 'tt', 'ps', 'so'] } };
}
// Past prices, which the database keeps by itself (price_history). Each store's last two for the summary, all of one item for its graph.
export const loadRecent = async () => got(await client().rpc('price_recent'));
export async function loadPast(plu) {
  const h = {};
  // shortcut: the newest 1000 rows, about three years of weekly checks, page through them when that is not enough
  got(await table('history').select('k,d,data').eq('plu', plu).order('d', { ascending: false }).limit(1000)).reverse().forEach(r => (h[r.k] ||= []).push({ ...r.data, d: r.d }));
  return h;
}
export const saveItem = async (plu, patch, log = []) => { got(await client().rpc('price_save', { changes: [{ plu, patch, log }] })); };
export async function addItem(it) {
  const { error } = await table('items').insert({ plu: it.plu, data: it });
  if (error && error.code === '23505') throw new Error(`Someone else just added PLU ${it.plu}. Open this page again to see it.`);
  if (error) throw error;
}
export const saveComment = async c => { got(await table('comments').insert({ id: c.id, plu: c.plu, field: c.field, text: c.text, by_email: me() })); };
export const dropComment = async id => { got(await table('comments').delete().eq('id', id)); };
export const savePlan = async data => { got(await table('settings').upsert({ id: 'plan', data })); };
export const loadTemplate = async () => { const r = got(await table('settings').select('data').eq('id', 'template').maybeSingle()); if (!r) throw new Error('The Excel layout is missing.'); return r.data; };
// The first time only: the items and the Excel layout from a file, because prices are never in the site's public code
export async function loadStart(file) {
  let d; try { d = JSON.parse(await file.text()); } catch (e) { /* said below */ }
  if (!Array.isArray(d?.items) || !d.items.length || !d.items.every(i => i.plu && i.name && i.stores) || !d.template) throw new Error('This is not the starting list file.');
  got(await table('settings').upsert({ id: 'template', data: d.template }));
  got(await table('items').insert(d.items.map(i => ({ plu: String(i.plu), data: i }))));
}

// ---- checks ----
const RUN = 'id,by_email,created_at,ended_at,status,message,done,total,locked_until';
export const running = async () => got(await table('checks').select(RUN).eq('status', 'running').maybeSingle());
export async function startCheck(plus, stores) {
  const { data, error } = await table('checks').insert({ plus, stores }).select(RUN).single();
  if (error && error.code === '23505') throw new Error('Another price check is already running. Try again when it is done.');
  if (error) throw error;
  return data;
}
export const stopCheck = async id => { got(await table('checks').update({ status: 'stopped' }).eq('id', id).eq('status', 'running')); };
// Follows a check until it ends. The function works in turns, so it is called again whenever it is not at work.
export async function follow(run, tick) {
  for (let idle = 0; ; idle++) {
    const r = got(await table('checks').select(RUN).eq('id', run.id).single());
    if (r.status === 'running' && !(r.locked_until && Date.parse(r.locked_until) > Date.now())) {
      const { error } = await client().functions.invoke('price-check');
      if (error && r.total === 0 && idle > 1) { await stopCheck(r.id); throw new Error('the price check service does not answer'); }
    }
    await tick(r, await changed());
    if (r.status !== 'running') return r;
    await new Promise(ok => setTimeout(ok, 4000));
  }
}
export function saveFile(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
}
