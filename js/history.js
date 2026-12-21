import { icon } from './icons.js';
// History: past endcaps and past store planograms. Only opened when someone asks for it.
// Endcap copies are saved when a new theme is imported, when an endcap is sent, and by hand.
// Store planograms are copied once per store per day they were edited.
import { state, persist } from './data.js';
import { listArchive, getArchive, saveArchive } from './storage.js';
import { esc, $, $$, toast, clone } from './util.js';
import { topbar, bindNav, endcapMini } from './ui.js';
import { bayHTML } from './shelves.js';
import { nav } from './app.js';

const fmt = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); };
const fmtDay = day => fmt(day + 'T12:00');

export function historyScreen(node) {
  const S = state();
  let tab = 'endcap', list = null, openId = null;
  node.innerHTML = topbar([['Planogram', '#/'], ['History']], '') + `
  <div class="card hist">
    <div class="hist-l"><div class="tabs" style="margin:0 0 12px"><button class="chip on" data-t="endcap">${icon('shopping-cart')} Endcaps</button><button class="chip" data-t="store">${icon('store')} Store planograms</button></div><div class="hist-list"><div class="mut">Loading…</div></div></div>
    <div class="hist-r"><div class="mut hist-empty">Pick one on the left to see it.</div></div>
  </div>`;
  bindNav(node, nav);
  $$('[data-t]', node).forEach(b => b.addEventListener('click', () => { tab = b.dataset.t; $$('[data-t]', node).forEach(x => x.classList.toggle('on', x === b)); openId = null; drawList(); $('.hist-r', node).innerHTML = '<div class="mut hist-empty">Pick one on the left to see it.</div>'; }));

  listArchive().then(rows => { list = rows.filter(r => r.meta); drawList(); }).catch(e => { $('.hist-list', node).innerHTML = `<div style="color:var(--red)">Could not load History: ${esc(e.message)}</div>`; });

  function drawList() {
    if (!list) return;
    const box = $('.hist-list', node);
    if (tab === 'endcap') {
      const eps = list.filter(r => r.meta.kind === 'endcap').sort((a, b) => b.meta.at.localeCompare(a.meta.at));
      box.innerHTML = eps.length ? eps.map(r => `<button class="hrow${r.id === openId ? ' on' : ''}" data-id="${esc(r.id)}"><b>${esc(r.meta.title)}</b><span class="mut">${r.meta.start ? `Promo ${fmtDay(r.meta.start)} – ${fmtDay(r.meta.end)} · ` : ''}${r.meta.items} items</span><span class="mut sm">${fmt(r.meta.at)} · ${esc(r.meta.reason || '')}</span></button>`).join('')
        : `<div class="mut">No past endcaps yet. A copy is kept each time you import a new theme or send an endcap, or press “Save a copy to History” on the endcap screen.</div>`;
    } else {
      const st = list.filter(r => r.meta.kind === 'store');
      const by = {};
      st.forEach(r => (by[r.meta.store] = by[r.meta.store] || []).push(r));
      box.innerHTML = S.stores.map(s => {
        const rows = (by[s.id] || []).sort((a, b) => b.meta.day.localeCompare(a.meta.day));
        return `<div class="hgrp"><div class="hgh">${esc(s.name)}</div>${rows.length ? rows.map(r => `<button class="hrow${r.id === openId ? ' on' : ''}" data-id="${esc(r.id)}"><b>${fmtDay(r.meta.day)}</b><span class="mut sm">as it was at the end of that day</span></button>`).join('') : '<div class="mut sm" style="padding:4px 10px 10px">No changes saved yet.</div>'}</div>`;
      }).join('');
    }
    $$('.hrow', box).forEach(b => b.addEventListener('click', () => open(b.dataset.id)));
  }

  async function open(id) {
    openId = id; drawList();
    const r = list.find(x => x.id === id), pane = $('.hist-r', node);
    pane.innerHTML = '<div class="mut hist-empty">Loading…</div>';
    let data;
    try { data = await getArchive(id); } catch (e) { pane.innerHTML = `<div style="color:var(--red)">${esc(e.message)}</div>`; return; }
    if (openId !== id || !data) return;
    if (r.meta.kind === 'endcap') {
      pane.innerHTML = `<div class="hist-h"><div><h2>${esc(data.title)}</h2><div class="mut">${r.meta.start ? `Promo ${fmtDay(r.meta.start)} – ${fmtDay(r.meta.end)} · ` : ''}${r.meta.items} items · saved ${fmt(r.meta.at)}${r.meta.by ? ' by ' + esc(r.meta.by) : ''}</div></div><button class="pill ac" data-reuse>${icon('undo-2')} Use this endcap again</button></div>
        <div class="hist-ec">${[0, 1].map(c => `<div><div class="sign">${esc(c ? data.sign2 : data.sign)}</div>${endcapMini({ ...data, shelves: c ? data.shelves2 : data.shelves }, 300, 460)}<div class="mut" style="text-align:center;font-size:12px;margin-top:6px">Endcap ${c + 1}</div></div>`).join('')}</div>`;
      $('[data-reuse]', pane).addEventListener('click', async () => {
        if (!confirm(`Put “${data.title}” back on the endcap screen? The endcap there now is saved to History first.`)) return;
        const ec = S.endcap;
        try { await saveArchive(`archive:endcap:${Date.now()}`, { kind: 'endcap', title: ec.title, theme: ec.feed ? ec.feed.theme : '', start: ec.feed ? ec.feed.start : '', end: ec.feed ? ec.feed.end : '', items: new Set([...ec.shelves.flat(), ...ec.shelves2.flat()]).size, reason: 'Before reusing ' + data.title }, clone(ec)); }
        catch (e) { toast('Could not save the current endcap first: ' + e.message); return; }
        Object.assign(ec, clone(data));
        persist(); toast(`${data.title} is back on the endcap ✓`); nav('#/endcap');
      });
    } else {
      const st = data;
      const side = (secs, label) => `<div class="hist-side"><div class="mut sm">${label}</div><div class="hist-secs">${secs.map((s, si) => `<div class="hist-sec" style="flex:${s.w}">${bayHTML(s, si, { gauge: false })}</div>`).join('')}</div></div>`;
      pane.innerHTML = `<div class="hist-h"><div><h2>${esc(st.name)}</h2><div class="mut">${fmtDay(r.meta.day)} · ${st.aisles.length} aisles · view only · empty aisles hidden</div></div></div>
        <div class="hist-store">${st.aisles.filter(a => [...a.sides.A, ...a.sides.B].some(s => s.shelves.some(sh => sh.blocks.length))).map(a => `<div class="hist-aisle"><b>Aisle ${a.num}${a.name ? ' · ' + esc(a.name) : ''}</b>${side(a.sides.A, 'Side A')}${side(a.sides.B, 'Side B')}</div>`).join('')}
        ${st.cooler ? `<div class="hist-aisle"><b>Cooler</b>${side(st.cooler.doors, 'Doors')}</div>` : ''}
        ${st.multideck ? `<div class="hist-aisle"><b>Multideck</b>${side(st.multideck.sides.A, 'Side A')}</div>` : ''}</div>`;
    }
  }
  return {};
}
