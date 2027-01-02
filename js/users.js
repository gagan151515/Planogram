// The Users page (#/users): who may open which part of the website. Rows of public.staff (supabase/users.sql);
// logins and passwords are made by the function "users" (supabase/functions/users), because that needs a key no website may hold.
import { client, remote, userEmail } from './storage.js';
import { state } from './data.js';
import { LEVELS, TYPES, OWN_STORE, setTypes, typeOf, isOwner, notSetUp } from './access.js';
import { LINKS } from './rail.js';
import { icon } from './icons.js';
import { $, $$, esc, toast, dialog } from './util.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';

const NAME = Object.fromEntries(LINKS.map(l => [l[0].slice(2), l[2]])), WORD = ['No access', 'See', 'Comment', 'Edit'];
const shop = id => (state().stores.find(s => s.id === id)?.name || id).replace(/^LFM\s+/, '');
const word = (k, v) => (k === 'users' && v ? 'Open' : WORD[v]), KEYS = Object.keys(LEVELS), ICON = Object.fromEntries(LINKS.map(l => [l[0].slice(2), l[1]]));
const head = first => `<div class="us-r us-hd"><span></span><span>${first}</span><span></span>${KEYS.map(k => `<span>${icon(ICON[k])}${esc(NAME[k])}</span>`).join('')}<span></span></div>`;
// A row of buttons per section: No access, See, Comment, Edit
const levels = access => Object.entries(LEVELS).map(([k, l]) => `<div class="us-l">${esc(NAME[k])}<span class="seg-tg" role="group" aria-label="${esc(NAME[k])}">${l.map(v => `<button type="button" data-k="${k}" data-v="${v}" class="${(access[k] || 0) === v ? 'on' : ''}" aria-pressed="${(access[k] || 0) === v}">${word(k, v)}</button>`).join('')}</span></div>`).join('');
const TYPES_ROW = 'feed:usertypes'; // the row of planogram_docs with the user types

async function logins(body) {
  const { error } = await client().functions.invoke('users', { body });
  if (!error) return;
  const said = error.context && error.context.json && await error.context.json().catch(() => null);
  throw new Error((said && said.error) || 'The part that makes logins could not be reached. It may not be set up in Supabase yet.');
}

export function usersScreen(node) {
  node.innerHTML = topbar([['Home page', '#/'], ['Users']]) + `
  <div class="us"><div class="us-h"><h1>Who can open what</h1><button class="pill ac" data-add hidden>${icon('plus')} Add a person</button></div><div class="card us-t" role="status">Loading…</div>
    <div class="us-h" data-types-h hidden><div><h2>User types</h2><p class="mut">Ready-made choices for a new person. A change here also changes everybody of that type.</p></div>${isOwner() ? `<button class="pill ac" data-new>${icon('plus')} New user type</button>` : ''}</div><div class="card us-t" data-types-t hidden></div></div>`;
  bindNav(node, nav);
  const box = $('.us-t', node);
  let people = [];
  if (!remote || notSetUp()) { box.textContent = 'This page is not set up yet. Run supabase/users.sql in Supabase once, then reload this page.'; return {}; }

  const save = async (p, row) => {
    const { data, error } = await client().from('staff').update(row).eq('email', p.email).select('email');
    if (error || !data.length) throw new Error(`Not saved. ${error ? error.message : 'Reload the page and try again.'}`);
  };
  async function load() {
    const [{ data, error }, kinds] = await Promise.all([client().from('staff').select('email,name,owner,access,stores').order('added_at'), client().from('planogram_docs').select('data').eq('id', TYPES_ROW).maybeSingle()]);
    if (error || kinds.error) { box.textContent = `The list did not load. Reload the page to try again. ${(error || kinds.error).message}`; return; }
    if (kinds.data) setTypes(kinds.data.data.types);
    people = data.sort((a, b) => b.owner - a.owner);
    $('[data-add]', node).hidden = false; $$('[data-types-h],[data-types-t]', node).forEach(x => { x.hidden = false; });
    draw();
  }
  function draw() {
    box.innerHTML = head('Person') + people.map((p, i) => { const n = esc(p.name || p.email); return `<div class="us-r"><i aria-hidden="true">${esc((p.name || p.email)[0].toUpperCase())}</i><div><b title="${esc(p.email)}">${n}</b>${p.name ? `<small>${esc(p.email)}</small>` : ''}${p.stores && p.access.plans ? `<small>Only ${esc(p.stores.map(shop).join(', ') || 'no store yet')}</small>` : ''}</div>${p.owner
      ? '<em class="own">Owner</em><small class="us-all">Everything, and only you can change this page for others</small><span></span>'
      : `<em>${esc(typeOf(p.access))}</em>${KEYS.map(k => `<select data-i="${i}" data-k="${k}" class="v${p.access[k] || 0}" aria-label="${esc(NAME[k])} for ${n}">${LEVELS[k].map(v => `<option value="${v}"${v === (p.access[k] || 0) ? ' selected' : ''}>${word(k, v)}</option>`).join('')}</select>`).join('')}<button class="pill flat sm" data-edit="${i}" aria-label="Edit ${n}">Edit</button>`}</div>`; }).join('');
    $('[data-types-t]', node).innerHTML = head('Type') + Object.entries(TYPES).map(([t, a]) => { const c = people.filter(p => !p.owner && typeOf(p.access) === t).length; return `<div class="us-r"><i aria-hidden="true">${icon('users')}</i><div><b>${esc(t)}</b><small>${c ? `${c} ${c > 1 ? 'people' : 'person'}` : 'Nobody yet'}</small></div><span></span>${KEYS.map(k => `<span class="us-v v${a[k] || 0}">${a[k] ? word(k, a[k]) : 'No access'}</span>`).join('')}${isOwner() ? `<button class="pill flat sm" data-type="${esc(t)}" aria-label="Edit ${esc(t)}">Edit</button>` : '<span></span>'}</div>`; }).join('');
  }
  // A choice in the list is saved right away.
  box.addEventListener('change', async e => {
    const s = e.target.closest('select'); if (!s) return;
    const p = people[s.dataset.i], k = s.dataset.k, access = { ...p.access, [k]: +s.value }, stores = access.plans ? p.stores : null;
    $$('select', s.closest('.us-r')).forEach(x => { x.disabled = true; });
    try { await save(p, { access, stores }); Object.assign(p, { access, stores }); toast(`${p.name || p.email}: ${NAME[k]}, ${word(k, access[k])} ✓`); } catch (x) { toast(x.message, 'ac'); }
    draw(); const at = $(`select[data-i="${s.dataset.i}"][data-k="${k}"]`, box); if (at) at.focus();
  });
  box.addEventListener('click', e => { const b = e.target.closest('[data-edit]'); if (b) form(people[b.dataset.edit]); });
  $('[data-add]', node).addEventListener('click', () => form());
  if (isOwner()) {
    $('[data-new]', node).addEventListener('click', () => typeForm());
    $('[data-types-t]', node).addEventListener('click', e => { const b = e.target.closest('[data-type]'); if (b) typeForm(b.dataset.type); });
  }

  // Make a user type, or change one: its name and what it may do in each section
  function typeForm(old) {
    const access = old ? { ...TYPES[old] } : {}, of = old ? people.filter(p => !p.owner && typeOf(p.access) === old) : [];
    dialog(`<h2>${old ? esc(old) : 'New user type'}</h2><form autocomplete="off"><div class="us-c one"><div><label>Name of this type<input class="field" data-n maxlength="30" required value="${esc(old || '')}"></label><h3>What they can do</h3><div data-levels></div>
      ${of.length ? `<p class="mut">This also changes ${esc(of.map(p => p.name || p.email).join(', '))}.</p>` : ''}</div></div>
      <div class="us-e" role="alert"></div><div class="foot">${old ? `<button type="button" class="pill danger" data-del>${icon('trash-2')} Delete this type</button>` : ''}<button type="button" class="pill flat" data-x>Cancel</button><button class="pill ac">Save</button></div></form>`, (d, close) => {
      d.classList.add('us-dlg', 'us-ty');
      const err = $('.us-e', d), show = () => { $('[data-levels]', d).innerHTML = levels(access); };
      show();
      $('[data-levels]', d).addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (!b) return; access[b.dataset.k] = +b.dataset.v; show(); $(`[data-k="${b.dataset.k}"][data-v="${b.dataset.v}"]`, d).focus(); err.textContent = ''; });
      const hadUsers = old && TYPES[old].users; // the old type opened Users, so without it they lose it
      const write = async (btn, list, after, said) => {
        btn.disabled = true; err.textContent = '';
        try {
          const { error } = await client().from('planogram_docs').upsert({ id: TYPES_ROW, data: { types: list }, updated_at: new Date().toISOString(), updated_by: userEmail() });
          if (error) throw new Error(`Not saved. ${error.message}`);
          setTypes(list);
          for (const p of after) await save(p, { access: { ...access, users: access.users || (hadUsers ? 0 : p.access.users) || 0 }, stores: access.plans ? p.stores : null });
          close(); toast(said);
        } catch (x) { err.textContent = x.message; btn.disabled = false; }
        load();
      };
      const all = Object.entries(TYPES).map(([name, a]) => ({ name, access: a, own: OWN_STORE.has(name) })), rest = all.filter(t => t.name !== old);
      $('[data-x]', d).addEventListener('click', close);
      const del = $('[data-del]', d);
      if (del) del.addEventListener('click', () => {
        if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = of.length ? 'Yes, delete it. The people keep their access' : 'Yes, delete it'; return; }
        write(del, rest, [], 'Deleted ✓');
      });
      $('form', d).addEventListener('submit', e => {
        e.preventDefault();
        const name = $('[data-n]', d).value.trim(), low = name.toLowerCase();
        if (!name) { err.textContent = 'Give it a name.'; return; }
        if (['own choice', 'owner'].includes(low) || rest.some(t => t.name.toLowerCase() === low)) { err.textContent = 'That name is taken. Pick another one.'; return; }
        if (!KEYS.some(k => access[k])) { err.textContent = 'Choose at least one section they can open.'; return; }
        const twin = rest.find(t => KEYS.every(k => (t.access[k] || 0) === (access[k] || 0)));
        if (twin) { err.textContent = `${twin.name} can already do exactly this.`; return; }
        write($('.foot .ac', d), old ? all.map(t => (t.name === old ? { ...t, name, access } : t)) : [...all, { name, access, own: false }], of, `${name} saved ✓`);
      });
    });
  }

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
        $('[data-types]', d).innerHTML = Object.keys(TYPES).map(t => chip(t === type, `data-t="${esc(t)}"`, t)).join('');
        $('[data-levels]', d).innerHTML = levels(access);
        $('[data-stores]', d).innerHTML = access.plans ? `<h3 style="margin-top:14px">Which stores</h3><div class="us-w">${chip(!stores, 'data-s=""', 'All stores')}${state().stores.map(s => chip(!!stores && stores.includes(s.id), `data-s="${s.id}"`, shop(s.id))).join('')}</div>` : '';
      };
      draw();
      d.addEventListener('click', e => {
        const b = e.target.closest('[data-t],[data-k],[data-s]'); if (!b) return;
        const { t, k, v, s } = b.dataset;
        if (t) { type = t; access = { ...TYPES[t] }; stores = OWN_STORE.has(t) ? stores || [] : null; }
        else if (k) { access[k] = +v; type = typeOf(access); }
        else if (!s) stores = null;
        else stores = (stores || []).includes(s) ? stores.filter(x => x !== s) : [...(stores || []), s].sort();
        const at = t ? `[data-t="${CSS.escape(t)}"]` : k ? `[data-k="${k}"][data-v="${v}"]` : `[data-s="${s}"]`;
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
          await save(p, { name, access, stores });
          if (password) await logins({ act: 'password', email: p.email, password });
        }, p ? 'Saved ✓ They see it after they reload the page' : `${name} can log in now ✓`);
      });
    });
  }
  load();
  return {};
}
