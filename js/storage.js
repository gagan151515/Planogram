// Where layouts are saved.
// Shared mode (js/config.js filled in): Supabase, so every store sees the same layouts and endcap.
//   Each store and the endcap is one row in planogram_docs; only changed rows are written.
// Local mode (config empty): this browser only (localStorage), like the old planner.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { localDay } from './util.js';
import { setAccess, canSave } from './access.js';

const KEY = 'planogram.v1';
let memory = null;          // fallback when localStorage is blocked
let sb = null;
let lastSaved = {};         // doc id -> JSON last written, to skip unchanged rows
let seen = {};              // doc id -> updated_at of the version this tab holds
let tried = {};             // doc id -> JSON last sent, in case only the answer got lost
let clash = [];             // doc ids someone else changed since this tab read them
let user = null;
const listeners = new Set();
let status = 'idle';

export const remote = !!(SUPABASE_URL && SUPABASE_KEY);
export const onStatus = fn => { listeners.add(fn); fn(status); return () => listeners.delete(fn); };
// The database gives keys back in another order, so rows are compared with their keys sorted.
const sorted = doc => JSON.stringify(doc, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(q => [q, v[q]])) : v));
export const unsaved = () => ['saving', 'error', 'clash'].includes(status);
const setStatus = s => { status = s; listeners.forEach(fn => fn(s)); };

export function client() {
  if (!sb) {
    if (!window.supabase || !window.supabase.createClient) throw new Error('The Supabase library did not load.');
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  }
  return sb;
}

// ---- sign-in (shared mode only) ----
export async function currentUser() {
  const { data } = await client().auth.getSession();
  user = data.session ? data.session.user : null;
  return user;
}
export async function signIn(email, password) {
  const { data, error } = await client().auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
  user = data.user;
  return user;
}
export async function signOut() { await client().auth.signOut(); user = null; }
export const userEmail = () => (user && user.email) || '';
// Signed in, but is this email on the staff list? (Rows are invisible to anyone who is not.) The row says what the person may open.
export async function isStaff() {
  const { data, error } = await client().from('staff').select('*').eq('email', userEmail().toLowerCase());
  if (error) throw error;
  if (data[0]) setAccess(data[0]);
  return data.length > 0;
}

// ---- documents ----
const docsOf = s => {
  const d = { endcap: s.endcap };
  if (s.settings) d.settings = s.settings;
  if (s.ideas) d.ideas = s.ideas;
  s.stores.forEach((st, i) => { d['store:' + st.id] = { ...st, order: i }; });
  return Object.fromEntries(Object.entries(d).filter(([id]) => canSave(id)));
};

function readLocal() {
  try { const t = localStorage.getItem(KEY); return t ? JSON.parse(t) : memory; } catch (e) { return memory; }
}
function writeLocal(s) {
  const t = JSON.stringify(s);
  memory = JSON.parse(t);
  try { localStorage.setItem(KEY, t); return true; } catch (e) { return false; }
}

export async function loadState() {
  if (!remote) return readLocal();
  setStatus('loading');
  // Past endcaps and planograms (archive:…) are loaded only when their page opens.
  const { data, error } = await client().from('planogram_docs').select('id,data,updated_at').not('id', 'like', 'archive:%').not('id', 'like', 'feed:%').not('id', 'like', 'outbox:%');
  if (error) { setStatus('error'); throw error; }
  setStatus('saved');
  if (!data.length) return null; // first run: caller seeds and saves
  const stores = [];
  let endcap = null, settings = null, ideas = null;
  data.forEach(r => {
    lastSaved[r.id] = sorted(r.data); seen[r.id] = r.updated_at;
    if (r.id === 'endcap') endcap = r.data;
    else if (r.id === 'settings') settings = r.data;
    else if (r.id === 'ideas') ideas = r.data;
    else if (r.id.startsWith('store:')) stores.push(r.data);
  });
  stores.sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  stores.forEach(st => delete st.order);
  return { v: 1, stores, endcap, settings, ideas, savedAt: null };
}

// The daily item list, for when the monthly sales (js/sales.js) can't be opened. It holds sales figures, so staff read it from the database;
// data/items.json is only for trying it locally and must never be committed.
let items = null;
export function loadItems() {
  items = items || fetchItems().catch(e => { items = null; throw e; });
  return items;
}
async function fetchItems() {
  if (!remote) { const r = await fetch('data/items.json'); return r.ok ? r.json() : null; }
  return feed('items');
}
// What a Google script sent (feed:items, feed:sales), or null
export async function feed(name) {
  const { data, error } = await client().from('planogram_docs').select('data').eq('id', 'feed:' + name).maybeSingle();
  if (error) throw error;
  return data && data.data;
}

// Changes staff made to the products list (js/listedit.js), one row each. shortcut: at most 1000, the database's limit for one answer.
const EKEY = 'planogram.items.v1', localEdits = () => JSON.parse(localStorage.getItem(EKEY) || '{}');
export async function loadEdits() {
  if (!remote) return Object.values(localEdits());
  const { data, error } = await client().from('planogram_docs').select('data').like('id', 'feed:item:%');
  if (error) throw error;
  return data.map(r => r.data);
}
export async function saveEdit(e) {
  if (!remote) { localStorage.setItem(EKEY, JSON.stringify({ ...localEdits(), [e.plu]: e })); return; }
  const { error } = await client().from('planogram_docs').upsert({ id: 'feed:item:' + e.plu, data: e, updated_at: new Date().toISOString(), updated_by: userEmail() });
  if (error) throw error;
}

let timer = null, pending = null, inflight = Promise.resolve();
let localStores = {};
export function saveState(s) {
  writeLocal(s); // also a local copy, so nothing is lost if the network drops
  if (!remote) {
    s.stores.forEach(st => { const j = JSON.stringify(st); if (localStores[st.id] && localStores[st.id] !== j) storeSnapshot(st); localStores[st.id] = j; });
    return true;
  }
  pending = s;
  setStatus('saving');
  clearTimeout(timer);
  timer = setTimeout(flush, 400);
  return true;
}

export function flush() {
  clearTimeout(timer);
  if (!pending) return inflight;
  const s = pending; pending = null;
  inflight = inflight.then(async () => {
    const rows = [];
    for (const [id, doc] of Object.entries(docsOf(s))) {
      const json = sorted(doc);
      if (lastSaved[id] !== json) rows.push({ id, data: JSON.parse(json), updated_at: new Date().toISOString(), updated_by: userEmail() });
    }
    if (!rows.length) { setStatus('saved'); return; }
    clash = [];
    const saved = [];
    try { for (const r of rows) if (await saveRow(r)) saved.push(r); else clash.push(r.id); }
    catch (e) { console.error(e); pending = pending || s; setStatus('error'); clearTimeout(timer); timer = setTimeout(flush, 15000); return; } // and again by itself
    // One copy per store per day it was edited, for Older versions (js/older.js).
    saved.filter(r => r.id.startsWith('store:')).forEach(r => storeSnapshot(r.data));
    if (clash.length) { pending = pending || s; setStatus('clash'); return; }
    setStatus(pending ? 'saving' : 'saved');
  });
  return inflight;
}

// Save now. False = it did not reach the database (yet).
export const saved = async () => { await flush(); return !['error', 'clash'].includes(status); };
if (globalThis.addEventListener) addEventListener('online', () => { if (status === 'error') flush(); });

// Write one row, but only over the version this tab last saw. False = someone else saved a newer one.
async function saveRow(r) {
  const docs = () => client().from('planogram_docs'), json = sorted(r.data);
  const done = at => { lastSaved[r.id] = json; seen[r.id] = at; return true; };
  for (let go = 0; go < 2; go++) {
    const { data, error } = await (seen[r.id] ? docs().update(r).eq('id', r.id).eq('updated_at', seen[r.id]) : docs().insert(r)).select('updated_at');
    if (error && error.code !== '23505') { tried[r.id] = json; throw error; }
    if (!error && data.length) return done(data[0].updated_at);
    const now = await docs().select('data,updated_at').eq('id', r.id).maybeSingle();
    if (now.error) throw now.error;
    const theirs = now.data && sorted(now.data.data);
    if (theirs === json) return done(now.data.updated_at);
    if (theirs !== lastSaved[r.id] && theirs !== tried[r.id]) return false;
    seen[r.id] = now.data.updated_at; // still what this tab knew: write again
  }
  return false;
}
export const clashes = () => clash;
// The person chose to save over the newer version.
export async function keepMine() {
  const { data, error } = await client().from('planogram_docs').select('id,updated_at').in('id', clash);
  if (error) { setStatus('error'); return; }
  data.forEach(r => { seen[r.id] = r.updated_at; });
  return flush();
}
export function dropMine() { clearTimeout(timer); pending = null; setStatus('saved'); }
// Has someone saved something since this tab last read or wrote it? Never while this tab has changes of its own to save.
export async function isStale() {
  if (!remote || status !== 'saved') return false;
  const { data, error } = await client().from('planogram_docs').select('id,updated_at').not('id', 'like', 'archive:%').not('id', 'like', 'feed:%').not('id', 'like', 'outbox:%');
  return !error && status === 'saved' && data.some(r => r.updated_at !== seen[r.id]);
}

// ---- history (past endcaps and planograms) ----
// Each copy is its own row "archive:<kind>:<…>" with { meta, data }. meta is small, so the list loads fast.
const AKEY = 'planogram.archive.v1';
const readArch = () => { try { return JSON.parse(localStorage.getItem(AKEY) || '{}'); } catch (e) { return {}; } };
const writeArch = a => { try { localStorage.setItem(AKEY, JSON.stringify(a)); } catch (e) { /* full: keep the newest in memory only */ } };

export async function saveArchive(id, meta, data) {
  const doc = { meta: { ...meta, at: meta.at || new Date().toISOString(), by: userEmail() }, data };
  if (!remote) { const a = readArch(); a[id] = doc; writeArch(a); return; }
  const { error } = await client().from('planogram_docs').upsert({ id, data: doc, updated_at: new Date().toISOString(), updated_by: userEmail() });
  if (error) throw error;
}
// Past endcaps. The store copies are left out (listVersions): the database returns at most 1000 rows.
export async function listArchive() {
  if (!remote) return Object.entries(readArch()).map(([id, d]) => ({ id, meta: d.meta }));
  const { data, error } = await client().from('planogram_docs').select('id,meta:data->meta').like('id', 'archive:endcap:%');
  if (error) throw error;
  return data;
}
// The kept copies of one store, newest last: one a day, and one before each big change.
export async function listVersions(store) {
  if (!remote) return Object.entries(readArch()).filter(([id]) => id.split(':')[2] === store).map(([id, d]) => ({ id, meta: d.meta }));
  const { data, error } = await client().from('planogram_docs').select('id,meta:data->meta').like('id', `archive:%:${store}:%`);
  if (error) throw error;
  return data;
}
export async function getArchive(id) {
  if (!remote) { const d = readArch()[id]; return d ? d.data : null; }
  const { data, error } = await client().from('planogram_docs').select('data').eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? data.data.data : null;
}
// Take an entry off the History list. It is only hidden (kept in the database), so it can't be lost by a slip.
export async function hideArchive(id) {
  if (!remote) { const a = readArch(); if (a[id]) { a[id].meta.hidden = true; writeArch(a); } return; }
  const { data, error } = await client().from('planogram_docs').select('data').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return;
  data.data.meta = { ...data.data.meta, hidden: true };
  const r = await client().from('planogram_docs').upsert({ id, data: data.data, updated_at: new Date().toISOString(), updated_by: userEmail() });
  if (r.error) throw r.error;
}
// Emails waiting for the Google script to send them ("outbox:<time>" rows).
export async function queueMail(id, doc) {
  const { error } = await client().from('planogram_docs').insert({ id, data: { ...doc, by: userEmail() }, updated_at: new Date().toISOString(), updated_by: userEmail() });
  if (error && error.code !== '23505') throw error; // 23505: this id is already queued, only the answer got lost
}
// Endcap emails that went out, with their item lists (the script drops the pictures).
export async function sentMails() {
  if (!remote) return [];
  const { data, error } = await client().from('planogram_docs').select('id,data').like('id', 'outbox:%').eq('data->>status', 'sent');
  if (error) throw error;
  return data;
}
export async function mailStatus(id) {
  if (!remote) return null;
  const { data, error } = await client().from('planogram_docs').select('status:data->>status,note:data->>note').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}
// The End Cap rows the Google script sends (apps-script/EndcapPush.gs). null if it never sent any.
export async function getFeedDoc() {
  if (!remote) return null;
  const { data, error } = await client().from('planogram_docs').select('data,updated_at').eq('id', 'feed:endcap').maybeSingle();
  if (error) throw error;
  return data ? { ...data.data, saved: data.updated_at } : null;
}
const snapped = {};
function storeSnapshot(st) {
  const id = st.id;
  // re-written through the day, so the copy is how the store looked at the end of that day
  clearTimeout(snapped[id]);
  snapped[id] = setTimeout(() => saveDay(st).catch(e => console.error(e)), 5000);
}
export function saveDay(st) { const day = localDay(); return saveArchive(`archive:store:${st.id}:${day}`, { kind: 'store', store: st.id, name: st.name, day }, st); }

export function resetState() { memory = null; try { localStorage.removeItem(KEY); } catch (e) {} }
