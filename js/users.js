// The Users page (#/users): who may open which part of the website. Rows of public.staff (supabase/users.sql);
// logins and passwords are made by the function "users" (supabase/functions/users), because that needs a key no website may hold.
import { client, remote } from './storage.js';
import { state } from './data.js';
import { LEVELS, TYPES, typeOf, notSetUp } from './access.js';
import { LINKS } from './rail.js';
import { icon } from './icons.js';
import { $, $$, esc, toast, dialog } from './util.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';

const NAME = Object.fromEntries(LINKS.map(l => [l[0].slice(2), l[2]])), WORD = ['No access', 'See', 'Comment', 'Edit'];
const shop = id => (state().stores.find(s => s.id === id)?.name || id).replace(/^LFM\s+/, '');
const sees = p => Object.keys(LEVELS).filter(k => p.access[k] > 0).map(k => NAME[k] + (p.access[k] === 1 && LEVELS[k].length > 2 ? ' (see)' : p.access[k] === 2 ? ' (comment)' : '')).join(', ') + (p.access.plans && p.stores ? `. Only ${p.stores.map(shop).join(', ') || 'no store yet'}` : '') || 'Nothing yet';

async function logins(body) {
  const { error } = await client().functions.invoke('users', { body });
  if (!error) return;
  const said = error.context && error.context.json && await error.context.json().catch(() => null);
  throw new Error((said && said.error) || 'The part that makes logins could not be reached. It may not be set up in Supabase yet.');
}

export function usersScreen(node) {
  node.innerHTML = topbar([['Home page', '#/'], ['Users']]) + `
  <div class="us"><div class="us-h"><h1>Who can open what</h1><button class="pill ac" data-add hidden>${icon('plus')} Add a person</button></div><div class="card us-t" role="status">Loading…</div></div>`;
  bindNav(node, nav);
  const box = $('.us-t', node);
  let people = [];
  if (!remote || notSetUp()) { box.textContent = 'This page is not set up yet. Run supabase/users.sql in Supabase once, then reload this page.'; return {}; }

  async function load() {
    const { data, error } = await client().from('staff').select('email,name,owner,access,stores').order('added_at');
    if (error) { box.textContent = `The list did not load. Reload the page to try again. ${error.message}`; return; }
    people = data.sort((a, b) => b.owner - a.owner);
    $('[data-add]', node).hidden = false;
    box.innerHTML = people.map((p, i) => `<div class="us-r"><i aria-hidden="true">${esc((p.name || p.email)[0].toUpperCase())}</i><div><b>${esc(p.name || p.email)}</b>${p.name ? `<small>${esc(p.email)}</small>` : ''}</div>${p.owner
      ? '<em class="own">Owner</em><small>Everything, and this page</small><span></span>' : `<em>${esc(typeOf(p.access))}</em><small>${esc(sees(p))}</small><button class="pill flat sm" data-edit="${i}" aria-label="Edit ${esc(p.name || p.email)}">Edit</button>`}</div>`).join('');
  }
  box.addEventListener('click', e => { const b = e.target.closest('[data-edit]'); if (b) form(people[b.dataset.edit]); });
  $('[data-add]', node).addEventListener('click', () => form());

  function form(p) {
    let access = p ? { ...p.access } : {}, stores = p ? p.stores && [...p.stores] : null, type = p ? typeOf(access) : '';
    dialog(`<h2>${p ? esc(p.name || p.email) : 'Add a person'}</h2><form autocomplete="off"><div class="us-c"><div>
        <label>Name<input class="field" data-n maxlength="80" required value="${esc(p ? p.name : '')}"></label>
        <label>Email<input class="field" type="email" data-m required value="${esc(p ? p.email : '')}"${p ? ' disabled' : ''} autocomplete="off"></label>
        <label>${p ? 'New password' : 'First password'}<input class="field" data-p minlength="8" maxlength="72" autocomplete="off" spellcheck="false"${p ? '' : ' required'}><small>${p ? 'Leave it empty to keep the old one.' : 'At least 8 characters. Give it to them, and they can log in right away.'}</small></label>
        ${p ? `<button type="button" class="pill danger" data-del>${icon('trash-2')} Remove this person</button>` : ''}</div>
      <div><h3>User type</h3><div class="us-w" data-types></div><h3>What they can open</h3><div data-levels></div><div data-stores></div></div></div>
      <div class="us-e" role="alert"></div><div class="foot"><button type="button" class="pill flat" data-x>Cancel</button><button class="pill ac">${p ? 'Save' : 'Add this person'}</button></div></form>`, (d, close) => {
      d.classList.add('us-dlg');
      const err = $('.us-e', d), chip = (on, attr, text) => `<button type="button" class="chip${on ? ' on' : ''}" aria-pressed="${on}" ${attr}>${esc(text)}</button>`;
      const draw = () => {
        $('[data-types]', d).innerHTML = Object.keys(TYPES).map(t => chip(t === type, `data-t="${t}"`, t)).join('');
        $('[data-levels]', d).innerHTML = Object.entries(LEVELS).map(([k, l]) => `<div class="us-l">${esc(NAME[k])}<span class="seg-tg" role="group" aria-label="${esc(NAME[k])}">${l.map(v => `<button type="button" data-k="${k}" data-v="${v}" class="${(access[k] || 0) === v ? 'on' : ''}" aria-pressed="${(access[k] || 0) === v}">${k === 'users' && v ? 'Open' : WORD[v]}</button>`).join('')}</span></div>`).join('');
        $('[data-stores]', d).innerHTML = access.plans ? `<h3 style="margin-top:14px">Which stores</h3><div class="us-w">${chip(!stores, 'data-s=""', 'All stores')}${state().stores.map(s => chip(!!stores && stores.includes(s.id), `data-s="${s.id}"`, shop(s.id))).join('')}</div>` : '';
      };
      draw();
      d.addEventListener('click', e => {
        const b = e.target.closest('[data-t],[data-k],[data-s]'); if (!b) return;
        const { t, k, v, s } = b.dataset;
        if (t) { type = t; access = { ...TYPES[t], users: access.users || 0 }; stores = t === 'Store manager' ? stores || [] : null; }
        else if (k) { access[k] = +v; type = typeOf(access); }
        else if (!s) stores = null;
        else stores = (stores || []).includes(s) ? stores.filter(x => x !== s) : [...(stores || []), s].sort();
        const at = t ? `[data-t="${t}"]` : k ? `[data-k="${k}"][data-v="${v}"]` : `[data-s="${s}"]`;
        draw(); $(at, d).focus(); err.textContent = '';
      });
      const run = async (btn, work, said) => {
        btn.disabled = true; err.textContent = '';
        try { await work(); close(); toast(said); load(); } catch (x) { err.textContent = x.message; btn.disabled = false; }
      };
      $('[data-x]', d).addEventListener('click', close);
      const del = $('[data-del]', d);
      if (del) del.addEventListener('click', () => {
        if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = `Yes, remove ${p.name || p.email} and their login`; return; }
        run(del, () => logins({ act: 'remove', email: p.email }), 'Removed ✓');
      });
      $('form', d).addEventListener('submit', e => {
        e.preventDefault();
        if (access.plans && stores && !stores.length) { err.textContent = 'Pick a store, or All stores.'; return; }
        const name = $('[data-n]', d).value.trim(), password = $('[data-p]', d).value;
        if (!access.plans) stores = null;
        run($('.foot .ac', d), async () => {
          if (!p) return logins({ act: 'add', email: $('[data-m]', d).value, name, password, access, stores });
          const { data, error } = await client().from('staff').update({ name, access, stores }).eq('email', p.email).select('email');
          if (error || !data.length) throw new Error(`Not saved. ${error ? error.message : 'Reload the page and try again.'}`);
          if (password) await logins({ act: 'password', email: p.email, password });
        }, p ? 'Saved ✓ They see it after they reload the page' : `${name} can log in now ✓`);
      });
    });
  }
  load();
  return {};
}
