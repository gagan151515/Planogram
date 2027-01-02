// The Users page (#/users): who may open which part of the website. Rows of public.staff (supabase/users.sql);
// logins and passwords are made by the function "users" (supabase/functions/users), because that needs a key no website may hold.
import { client, remote } from './storage.js';
import { state } from './data.js';
import { LEVELS, TYPES, typeOf, notSetUp } from './access.js';
import { LINKS } from './rail.js';
import { icon } from './icons.js';
import { $, $$, esc, toast } from './util.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';

const NAME = Object.fromEntries(LINKS.map(l => [l[0].slice(2), l[2]])), WORD = ['No access', 'See', 'Comment', 'Edit'];
const shop = id => (state().stores.find(s => s.id === id)?.name || id).replace(/^LFM\s+/, '');
const word = (k, v) => (k === 'users' && v ? 'Open' : WORD[v]), KEYS = Object.keys(LEVELS), ICON = Object.fromEntries(LINKS.map(l => [l[0].slice(2), l[1]]));
const HEAD = `<div class="us-r us-hd"><span></span><span>Person</span><span>User type</span>${KEYS.map(k => `<span>${icon(ICON[k])}${esc(NAME[k])}</span>`).join('')}<span></span></div>`;
async function logins(body) {
  const { error } = await client().functions.invoke('users', { body });
  if (!error) return;
  const said = error.context && error.context.json && await error.context.json().catch(() => null);
  throw new Error((said && said.error) || 'The part that makes logins could not be reached. It may not be set up in Supabase yet.');
}

export function usersScreen(node) {
  node.innerHTML = topbar([['Home page', '#/'], ['Users']]) + `
  <div class="us"><h1>Who can open what</h1><div class="card us-t" role="status">Loading…</div></div>`;
  bindNav(node, nav);
  const box = $('.us-t', node);
  let people = [], fresh = { access: {}, stores: null }; // fresh: the person being added in the first row
  if (!remote || notSetUp()) { box.textContent = 'This page is not set up yet. Run supabase/users.sql in Supabase once, then reload this page.'; return {}; }

  const at = i => (i === 'new' ? fresh : people[i]);
  const save = async (p, row) => {
    const { data, error } = await client().from('staff').update(row).eq('email', p.email).select('email');
    if (error || !data.length) throw new Error(`Not saved. ${error ? error.message : 'Reload the page and try again.'}`);
  };
  async function load() {
    const { data, error } = await client().from('staff').select('email,name,owner,access,stores').order('added_at');
    if (error) { box.textContent = `The list did not load. Reload the page to try again. ${error.message}`; return; }
    people = data.sort((a, b) => b.owner - a.owner);
    draw();
  }
  // The choices of one person, as a list: user type, a level per section, and the stores if they open planograms
  const choices = (p, i, who) => { const type = typeOf(p.access); return [`<select data-i="${i}" data-k="type" aria-label="User type of ${who}">${(type in TYPES ? [] : [type]).concat(Object.keys(TYPES)).map(t => `<option${t === type ? ' selected' : ''}>${t}</option>`).join('')}</select>`, ...KEYS.map(k => `<select data-i="${i}" data-k="${k}" class="v${p.access[k] || 0}" aria-label="${esc(NAME[k])} for ${who}">${LEVELS[k].map(v => `<option value="${v}"${v === (p.access[k] || 0) ? ' selected' : ''}>${word(k, v)}</option>`).join('')}</select>`)]; };
  const shops = (p, i, who) => { const chip = (on, s, text) => `<button type="button" class="chip${on ? ' on' : ''}" aria-pressed="${on}" data-i="${i}" data-s="${s}">${esc(text)}</button>`; return p.access.plans ? `<div class="us-w" role="group" aria-label="Stores of ${who}"><span>${p.stores && !p.stores.length ? 'Pick a store' : 'Stores'}</span>${chip(!p.stores, '', 'All stores')}${state().stores.map(s => chip(!!p.stores && p.stores.includes(s.id), s.id, shop(s.id))).join('')}</div>` : ''; };
  const field = (p, i, f, label, more) => `<input class="field" data-i="${i}" data-f="${f}" value="${esc(p[f] || '')}" placeholder="${label}" aria-label="${label}" autocomplete="off" ${more}>`;
  const PW = 'minlength="8" maxlength="72" spellcheck="false"';
  function draw(focus) {
    box.innerHTML = `<form class="us-new"><h2>Add a person</h2><div class="us-nf">${field(fresh, 'new', 'name', 'Name', 'maxlength="80" required')}${field(fresh, 'new', 'email', 'Email', 'type="email" required')}${field(fresh, 'new', 'password', 'First password, 8 or more characters', `${PW} required`)}</div>
      <div class="us-nc">${choices(fresh, 'new', 'the new person').map((c, n) => `<label><span>${n ? icon(ICON[KEYS[n - 1]]) + esc(NAME[KEYS[n - 1]]) : 'User type'}</span>${c}</label>`).join('')}</div><div class="us-ns">${shops(fresh, 'new', 'the new person')}<button class="pill ac">${icon('plus')} Add</button></div></form>${HEAD}` + people.map((p, i) => { const n = esc(p.name || p.email); return `<div class="us-p"><div class="us-r"><i aria-hidden="true">${esc((p.name || p.email)[0].toUpperCase())}</i><div><b title="${esc(p.email)}">${n}</b>${p.name ? `<small title="${esc(p.email)}">${esc(p.email)}</small>` : ''}</div>${p.owner
      ? '<em class="own">Owner</em><small class="us-all">Everything, and only you can change this page for others</small><span></span>'
      : `${choices(p, i, n).join('')}<button class="pill flat sm" data-edit="${i}" aria-expanded="${!!p.open}" aria-label="Name, password and removing ${n}">${p.open ? 'Close' : 'More'}</button>`}</div>${p.owner ? '' : shops(p, i, n)}${p.open ? `<form class="us-f" data-i="${i}">${field(p, i, 'rename', 'Name', 'maxlength="80" required')}${field(p, i, 'password', 'New password, or leave it empty', PW)}<button class="pill ac">Save</button><button type="button" class="pill danger" data-del="${i}">${icon('trash-2')} Remove this person</button></form>` : ''}</div>`; }).join('');
    const f = focus && $(focus, box); if (f) f.focus();
  }
  // A choice is saved right away. For a new person it waits for Add.
  async function choose(i, row, said, focus) {
    const p = at(i);
    if (i !== 'new') {
      $$('select,.chip', $$('.us-p', box)[i]).forEach(x => { x.disabled = true; });
      try { await save(p, row); toast(`${p.name || p.email}: ${said} ✓`); } catch (x) { toast(x.message, 'ac'); draw(focus); return; }
    }
    Object.assign(p, row); draw(focus);
  }
  box.addEventListener('input', e => { const { i, f } = e.target.dataset; if (f) at(i)[f] = e.target.value; });
  box.addEventListener('change', e => {
    const { i, k } = e.target.dataset; if (!k) return;
    const p = at(i), v = e.target.value, access = k === 'type' ? { ...TYPES[v], users: p.access.users || 0 } : { ...p.access, [k]: +v };
    // a store manager always gets stores picked by hand
    const stores = !access.plans ? null : k !== 'type' ? p.stores : v === 'Store manager' ? p.stores || [] : null;
    choose(i, { access, stores }, k === 'type' ? v : `${NAME[k]}, ${word(k, +v)}`, `select[data-i="${i}"][data-k="${k}"]`);
  });
  box.addEventListener('click', async e => {
    const b = e.target.closest('[data-s],[data-edit],[data-del]'); if (!b) return;
    const { i, s, edit, del } = b.dataset;
    if (edit) { const p = people[edit]; p.open = !p.open; p.rename = p.name; p.password = ''; draw(p.open ? `[data-i="${edit}"][data-f="rename"]` : `[data-edit="${edit}"]`); return; }
    if (del) {
      const p = people[del];
      if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = `Yes, remove ${p.name || p.email} and their login`; return; }
      b.disabled = true;
      try { await logins({ act: 'remove', email: p.email }); toast('Removed ✓'); load(); } catch (x) { toast(x.message, 'ac'); b.disabled = false; }
      return;
    }
    const p = at(i), old = p.stores || [], stores = !s ? null : old.includes(s) ? old.filter(x => x !== s) : [...old, s].sort();
    choose(i, { access: p.access, stores }, stores ? stores.map(shop).join(', ') || 'no store' : 'All stores', `[data-i="${i}"][data-s="${s}"]`);
  });
  box.addEventListener('submit', async e => {
    e.preventDefault();
    const i = e.target.dataset.i, p = at(i || 'new'), btn = $('button.ac', e.target);
    if (!i && !KEYS.some(k => p.access[k])) { toast('Choose at least one section they can open.', 'ac'); return; }
    if (!i && p.access.plans && p.stores && !p.stores.length) { toast('Pick a store, or All stores.', 'ac'); return; }
    btn.disabled = true;
    try {
      if (i) {
        const name = p.rename.trim();
        await save(p, { name }); p.name = name;
        if (p.password) await logins({ act: 'password', email: p.email, password: p.password });
        p.open = false; p.password = ''; toast('Saved ✓'); draw(`[data-edit="${i}"]`);
      } else {
        await logins({ act: 'add', email: p.email, name: p.name.trim(), password: p.password, access: p.access, stores: p.stores });
        toast(`${p.name.trim()} can log in now ✓`); fresh = { access: {}, stores: null }; load();
      }
    } catch (x) { toast(x.message, 'ac'); btn.disabled = false; }
  });
  load();
  return {};
}
