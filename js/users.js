// The Users page (#/users): who may open which part of the website. Rows of public.staff (supabase/users.sql);
// logins and passwords are made by the function "users" (supabase/functions/users), because that needs a key no website may hold.
import { client, remote, userEmail } from './storage.js';
import { state } from './data.js';
import { LEVELS, TYPES, typeOf, notSetUp } from './access.js';
import { LINKS } from './rail.js';
import { icon } from './icons.js';
import { $, $$, esc, toast } from './util.js';
import { topbar, bindNav, askSave } from './ui.js';
import { nav } from './app.js';

const NAME = Object.fromEntries(LINKS.map(l => [l[0].slice(2), l[2]])), WORD = ['No access', 'See', 'Comment', 'Edit'];
const shop = id => (state().stores.find(s => s.id === id)?.name || id).replace(/^LFM\s+/, '');
const word = (k, v) => (k === 'users' && v ? 'Open' : WORD[v]), KEYS = Object.keys(LEVELS), ICON = Object.fromEntries(LINKS.map(l => [l[0].slice(2), l[1]]));
const HEAD = `<div class="us-r us-hd"><span>Person</span><span>User type</span>${KEYS.map(k => `<span>${icon(ICON[k])}${esc(NAME[k])}</span>`).join('')}<span>Stores</span><span></span></div>`;
async function logins(body) {
  const { error } = await client().functions.invoke('users', { body });
  if (!error) return;
  const said = error.context && error.context.json && await error.context.json().catch(() => null);
  throw new Error((said && said.error) || 'The part that makes logins could not be reached. It may not be set up in Supabase yet.');
}

export function usersScreen(node) {
  node.innerHTML = topbar([['Home page', '#/'], ['Users']], `<button class="pill dk" data-save>${icon('save')} Save <span class="dirty-dot" hidden></span></button>`) + `
  <div class="us"><h1>Who can open what</h1><div class="card us-t" role="status">Loading…</div><div class="card us-pop" popover></div></div>`;
  bindNav(node, nav);
  const box = $('.us-t', node), pop = $('.us-pop', node), dot = $('.dirty-dot', node);
  let people = [], fresh = { access: {}, stores: null }, busy = null; // fresh: the person being added in the first row
  if (!remote || notSetUp()) { $('[data-save]', node).remove(); box.textContent = 'This page is not set up yet. Run supabase/users.sql in Supabase once, then reload this page.'; return {}; }

  const at = i => (i === 'new' ? fresh : people[i]), me = (userEmail() || '').toLowerCase();
  const now = p => JSON.stringify([p.access, p.stores]), kept = p => ({ ...p, was: now(p) }); // was: as it is in the database
  const named = p => p.open && p.rename.trim() && p.rename.trim() !== p.name, changed = p => now(p) !== p.was || named(p) || !!p.password;
  const typed = () => ['name', 'email', 'password'].some(f => fresh[f]), dirty = () => people.some(changed) || typed();
  const mark = () => { dot.hidden = !dirty(); };
  async function load() {
    const { data, error } = await client().from('staff').select('email,name,owner,access,stores').order('added_at');
    if (error) { box.textContent = `The list did not load. Reload the page to try again. ${error.message}`; return; }
    people = data.sort((a, b) => b.owner - a.owner).map(kept);
    draw();
  }
  // One line of choices: user type, a level per section, and the stores if they open planograms
  const choices = (p, i, who) => { const type = typeOf(p.access); return `<select data-i="${i}" data-k="type" aria-label="User type of ${who}">${(type in TYPES ? [] : [type]).concat(Object.keys(TYPES)).map(t => `<option${t === type ? ' selected' : ''}>${t}</option>`).join('')}</select>${KEYS.map(k => `<select data-i="${i}" data-k="${k}" class="v${p.access[k] || 0}" aria-label="${esc(NAME[k])} for ${who}">${LEVELS[k].map(v => `<option value="${v}"${v === (p.access[k] || 0) ? ' selected' : ''}>${word(k, v)}</option>`).join('')}</select>`).join('')}${p.access.plans ? `<button type="button" class="us-sb" data-shops="${i}" aria-haspopup="true" aria-label="Stores of ${who}: ${esc(shopText(p))}" title="${p.stores ? esc(p.stores.map(shop).join(', ')) : ''}"><span>${esc(shopText(p))}</span></button>` : '<span class="us-no">–</span>'}`; };
  const shopText = p => (!p.stores ? 'All stores' : !p.stores.length ? 'Pick a store' : p.stores.length > 1 ? `${p.stores.length} stores` : shop(p.stores[0]));
  const field = (p, i, f, label, more) => `<input class="field" data-i="${i}" data-f="${f}" value="${esc(p[f] || '')}" placeholder="${label}" aria-label="${label}" autocomplete="off" ${more}>`;
  const PW = 'minlength="8" maxlength="72" spellcheck="false" title="8 or more characters"';
  function draw(focus) {
    box.innerHTML = `${HEAD}<form class="us-r us-new" aria-label="Add a person"><div>${field(fresh, 'new', 'name', 'New name', 'maxlength="80" required')}${field(fresh, 'new', 'email', 'Email', 'type="email" required')}${field(fresh, 'new', 'password', 'Password', `${PW} required`)}</div>${choices(fresh, 'new', 'the new person')}<button class="pill ac">${icon('plus')} Add</button></form>` + people.map((p, i) => { const n = esc(p.name || p.email), all = p.owner ? 'Everything, and only you can change this page for others' : p.email === me ? 'This is you. Someone else has to change what you can open' : ''; return `<div class="us-p"><div class="us-r"><div title="${esc(p.email)}"><i aria-hidden="true">${esc((p.name || p.email)[0].toUpperCase())}</i><b>${n}</b>${p.name ? `<small>${esc(p.email)}</small>` : ''}</div>${all
      ? `<em class="own">${p.owner ? 'Owner' : esc(typeOf(p.access))}</em><small class="us-all">${all}</small>`
      : `${choices(p, i, n)}<button class="pill flat" data-edit="${i}" aria-expanded="${!!p.open}" title="Name, password, remove" aria-label="Name, password and removing ${n}">${icon(p.open ? 'x' : 'ellipsis')}</button>`}</div>${p.open ? `<div class="us-f">${field(p, i, 'rename', 'Name', 'maxlength="80"')}${field(p, i, 'password', 'New password, or leave it empty', PW)}<button type="button" class="pill danger" data-del="${i}">${icon('trash-2')} Remove this person</button></div>` : ''}</div>`; }).join('');
    mark();
    const f = focus && $(focus, box); if (f) f.focus();
  }
  function drawShops(i) {
    const p = at(i), row = (on, s, text) => `<label><input type="checkbox" data-i="${i}" data-s="${s}"${on ? ' checked' : ''}>${esc(text)}</label>`;
    pop.innerHTML = row(!p.stores, '', 'All stores') + state().stores.map(s => row(!!p.stores && p.stores.includes(s.id), s.id, shop(s.id))).join('');
  }
  const noStore = p => p.access.plans && p.stores && !p.stores.length;
  // Save writes every change on the page, and adds the person typed in the first row. False = something is not saved.
  async function saveAll(quiet) {
    const list = people.filter(changed);
    for (const p of list) {
      const who = p.name || p.email;
      if (noStore(p)) { toast(`Pick a store for ${who}, or All stores.`, 'ac'); return false; }
      if (p.password && p.password.length < 8) { toast(`The new password of ${who} needs 8 or more characters.`, 'ac'); return false; }
    }
    try {
      for (const p of list) {
        const name = named(p) ? p.rename.trim() : p.name, sent = now(p);
        const { data, error } = await client().from('staff').update({ access: p.access, stores: p.stores, name }).eq('email', p.email).select('email');
        if (error || !data.length) throw new Error(`${p.name || p.email} is not saved. ${error ? error.message : 'Reload the page and try again.'}`);
        p.name = name; p.was = sent;
        if (p.password) { await logins({ act: 'password', email: p.email, password: p.password }); p.password = ''; }
        p.open = false;
      }
    } catch (x) { toast(x.message, 'ac'); mark(); return false; }
    if (typed() && !quiet) { if (list.length) draw(); return add(); }
    if (!quiet) { toast(list.length ? 'Saved ✓' : 'Everything is saved already'); draw(); }
    return true;
  }
  async function add() {
    const p = fresh, form = $('.us-new', box);
    if (!form.reportValidity()) return false;
    if (!KEYS.some(k => p.access[k])) { toast('Choose at least one section they can open.', 'ac'); return false; }
    if (noStore(p)) { toast('Pick a store, or All stores.', 'ac'); return false; }
    try { await logins({ act: 'add', email: p.email, name: p.name.trim(), password: p.password, access: p.access, stores: p.stores }); }
    catch (x) { toast(x.message, 'ac'); return false; }
    people.push(kept({ email: p.email.trim().toLowerCase(), name: p.name.trim(), owner: false, access: p.access, stores: p.stores }));
    fresh = { access: {}, stores: null }; draw(); toast(`${p.name.trim()} can log in now ✓`);
    return true;
  }
  // one at a time, so a double click never saves or adds twice
  const once = work => (busy = busy || work().finally(() => { busy = null; $$('.dk,.us-new .ac', node).forEach(b => { b.disabled = false; }); }), $$('.dk,.us-new .ac', node).forEach(b => { b.disabled = true; }), busy);

  box.addEventListener('input', e => { const { i, f } = e.target.dataset; if (f) { at(i)[f] = e.target.value; mark(); } });
  box.addEventListener('change', e => {
    const { i, k } = e.target.dataset; if (!k) return;
    const p = at(i), v = e.target.value, had = p.access.plans;
    p.access = k === 'type' ? { ...TYPES[v], users: p.access.users || 0 } : { ...p.access, [k]: +v };
    // a store manager always gets stores picked by hand
    p.stores = !p.access.plans ? null : k !== 'type' ? p.stores : v === 'Store manager' ? p.stores || [] : null;
    draw(`select[data-i="${i}"][data-k="${k}"]`);
    if (!had && noStore(p)) $(`[data-shops="${i}"]`, box).click();
  });
  pop.addEventListener('change', e => {
    const { i, s } = e.target.dataset, p = at(i), old = p.stores || [];
    p.stores = !s ? null : old.includes(s) ? old.filter(x => x !== s) : [...old, s].sort();
    draw(); drawShops(i); $(`[data-s="${s}"]`, pop).focus();
  });
  box.addEventListener('click', async e => {
    const b = e.target.closest('[data-shops],[data-edit],[data-del]'); if (!b) return;
    const { shops, edit, del } = b.dataset;
    if (shops) { const q = b.getBoundingClientRect(); drawShops(shops); pop.showPopover(); pop.style.left = Math.min(q.left, innerWidth - pop.offsetWidth - 12) + 'px'; pop.style.top = Math.min(q.bottom + 6, innerHeight - pop.offsetHeight - 12) + 'px'; $('input', pop).focus(); return; }
    if (edit) { const p = people[edit]; p.open = !p.open; p.rename = p.name; p.password = ''; draw(p.open ? `[data-i="${edit}"][data-f="rename"]` : `[data-edit="${edit}"]`); return; }
    const p = people[del];
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = `Yes, remove ${p.name || p.email} and their login`; return; }
    b.disabled = true;
    try { await logins({ act: 'remove', email: p.email }); people.splice(people.indexOf(p), 1); draw(); toast('Removed ✓'); } catch (x) { toast(x.message, 'ac'); b.disabled = false; }
  });
  box.addEventListener('submit', e => { e.preventDefault(); once(add); });
  $('[data-save]', node).addEventListener('click', () => once(saveAll));
  load();
  return {
    guard(go) { if (!dirty()) return true; askSave('Users', () => once(saveAll), () => { people = []; fresh = { access: {}, stores: null }; }, go); return false; },
    leave() { if (people.some(changed)) saveAll(true); },
  };
}
