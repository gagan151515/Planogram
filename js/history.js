import { endsOf } from './ends.js';
import { islandsOf, sideNames } from './islands.js';
import { icon } from './icons.js';
// History: past endcaps and past store planograms. Only opened when someone asks for it.
// Endcap copies are saved when a new theme is imported, when an endcap is sent, and by hand.
// Store planograms are copied once per store per day they were edited.
import { state, persist } from './data.js';
import { listArchive, getArchive, saveArchive, hideArchive, sentMails } from './storage.js';
import { isSent, mailTime, lostSends, fromMail } from './sends.js';
import { ecViewHTML } from './ecview.js';
import { capZoom, zoomCtl } from './capzoom.js';
import { sendEndcapDialog } from './send.js';
import { esc, $, $$, toast, clone } from './util.js';
import { can, EDIT } from './access.js';
import { topbar, bindNav } from './ui.js';
import { bayHTML } from './shelves.js';
import { asSent } from './products.js';
import { nav } from './app.js';

const fmt = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); };
const fmtDay = day => fmt(day + 'T12:00');
const fmtTime = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); };

async function bringBack(list, stores) {
  if (!can('endcap', EDIT)) return; // it saves what it finds
  const names = { ho: 'Head Office', ...Object.fromEntries(stores.map(s => [s.id, s.name])) };
  for (const m of lostSends(await sentMails(), list)) {
    const at = mailTime(m), mail = m.data, far = r => Math.abs(Date.parse(r.meta.sentAt || r.meta.at) - at);
    const near = list.filter(r => r.meta.kind === 'endcap' && r.meta.title === mail.title).sort((a, b) => far(a) - far(b))[0];
    const data = fromMail(mail, near && await getArchive(near.id)), sentAt = new Date(at).toISOString();
    const meta = { kind: 'endcap', status: 'sent', title: mail.title, theme: near ? near.meta.theme : '', start: near ? near.meta.start : mail.from, end: near ? near.meta.end : mail.until, items: mail.items.length, reason: 'Brought back from the email', sentAt, sentTo: mail.to.map(k => names[k] || k), from: mail.from, until: mail.until, at: sentAt };
    await saveArchive(`archive:endcap:${at}`, meta, data);
    list.push({ id: `archive:endcap:${at}`, meta });
  }
}

export function historyScreen(node) {
  const S = state();
  let tab = 'endcap', list = null, openId = null, zoomer = null;
  const dropZoom = () => { if (zoomer) zoomer.leave(); zoomer = null; };
  node.innerHTML = topbar([['Home page', '#/'], ['Endcaps', '#/endcap'], ['Sent endcaps']], '') + `
  <div class="card hist">
    <div class="hist-l"><h2 class="hist-t">Sent endcaps</h2><div class="hist-list"><div class="mut">Loading…</div></div></div>
    <div class="hist-r"><div class="mut hist-empty">Pick one on the left to see it.</div></div>
  </div>`;
  bindNav(node, nav);
  $$('[data-t]', node).forEach(b => b.addEventListener('click', () => { tab = b.dataset.t; $$('[data-t]', node).forEach(x => x.classList.toggle('on', x === b)); openId = null; drawList(); $('.hist-r', node).innerHTML = '<div class="mut hist-empty">Pick one on the left to see it.</div>'; }));

  listArchive().then(async rows => { rows = rows.filter(r => r.meta); await bringBack(rows, S.stores).catch(e => { console.error(e); toast('Could not check for missing sends. Reload the page to try again.'); }); list = rows; drawList(); }).catch(e => { $('.hist-list', node).innerHTML = `<div style="color:var(--red)">Could not load the sent endcaps. Check your internet, then reload the page. (${esc(e.message)})</div>`; });

  function drawList() {
    if (!list) return;
    const box = $('.hist-list', node);
    if (tab === 'endcap') {
      // Sent (finalised) endcaps are the history. Saved-but-not-sent ones sit in a folded list below.
      const eps = list.filter(r => r.meta.kind === 'endcap' && !r.meta.hidden).sort((a, b) => (b.meta.sentAt || b.meta.at).localeCompare(a.meta.sentAt || a.meta.at));
      const sent = eps.filter(isSent), drafts = eps.filter(r => !isSent(r));
      const row = r => `<div class="hrow-w"><button class="hrow${r.id === openId ? ' on' : ''}" data-id="${esc(r.id)}"><b>${esc(r.meta.title)}</b><span class="mut">${r.meta.start ? `Promo ${fmtDay(r.meta.start)} – ${fmtDay(r.meta.end)} · ` : ''}${r.meta.items} items</span><span class="mut sm">${isSent(r) ? `Sent ${fmtTime(r.meta.sentAt || r.meta.at)}${r.meta.sentTo ? ` to ${r.meta.sentTo.length === 1 ? esc(r.meta.sentTo[0]) : r.meta.sentTo.length + ' places'}` : ''}` : `Saved ${fmt(r.meta.at)}`}</span></button><button class="hx" data-hide="${esc(r.id)}" title="Remove from Sent endcaps" aria-label="Remove ${esc(r.meta.title)} from Sent endcaps">${icon('x')}</button></div>`;
      box.innerHTML = (sent.length ? sent.map(row).join('') : `<div class="mut" style="padding:4px 2px 10px">Nothing sent yet.</div>`);
      if (!sent.length) {
        $('.hist-r', node).innerHTML = `<div class="hist-empty"><div class="empty"><h3>Every endcap you send is kept here</h3><p class="mut">You see it exactly as the stores got it, and you can send it again. Send your first one from the endcap screen, with Send at the top right.</p><button class="pill ac" data-toec>Open the endcap</button></div></div>`;
        $('[data-toec]', node).addEventListener('click', () => nav('#/endcap'));
      }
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
    $$('[data-hide]', box).forEach(b => b.addEventListener('click', async e => {
      e.stopPropagation();
      const id = b.dataset.hide, r = list.find(x => x.id === id);
      if (!confirm(`Remove “${r.meta.title}” from Sent endcaps?`)) return;
      if (!confirm(`Are you sure? “${r.meta.title}” was sent to the stores. It will no longer show in Sent endcaps.`)) return;
      try { await hideArchive(id); } catch (err) { toast('Could not remove it. Check your internet and try again. ' + err.message); return; }
      r.meta.hidden = true;
      if (openId === id) { openId = null; dropZoom(); $('.hist-r', node).innerHTML = '<div class="mut hist-empty">Pick one on the left to see it.</div>'; }
      drawList(); toast('Removed from Sent endcaps');
    }));
  }

  async function open(id) {
    openId = id; drawList(); dropZoom();
    const r = list.find(x => x.id === id), pane = $('.hist-r', node);
    pane.innerHTML = '<div class="mut hist-empty">Loading…</div>';
    let data;
    try { data = await getArchive(id); } catch (e) { pane.innerHTML = `<div style="color:var(--red)">${esc(e.message)}</div>`; return; }
    if (openId !== id || !data || !node.isConnected) return;
    if (r.meta.kind === 'endcap') {
      asSent(data, r.meta.sentAt || r.meta.at);
      const sentOne0 = r.meta.status === 'sent' || /^Sent to/.test(r.meta.reason || '');
      const sentNote = r.meta.status === 'sent' || /^Sent to/.test(r.meta.reason || '') ? `Sent ${fmtTime(r.meta.sentAt || r.meta.at)}${r.meta.sentTo ? ' to ' + esc(r.meta.sentTo.join(', ')) : ''}` : `Saved ${fmt(r.meta.at)}, not sent yet`;
      pane.innerHTML = `<div class="hist-h"><div><h2>${esc(data.title)}</h2><div class="mut">${r.meta.start ? `Promo ${fmtDay(r.meta.start)} – ${fmtDay(r.meta.end)} · ` : ''}${r.meta.items} items · ${sentNote}</div></div><span class="row" style="flex-wrap:wrap;justify-content:flex-end">${sentOne0 ? `<button class="pill ac" data-again>${icon('send')} Send again</button>` : ''}<button class="pill${sentOne0 ? ' flat' : ''}" data-reuse>${sentOne0 ? `${icon('pencil')} Edit a copy` : `${icon('undo-2')} Keep working on it`}</button></span></div><div class="ec-stage">${ecViewHTML(data)}</div>${zoomCtl()}`;
      dropZoom(); zoomer = capZoom(pane, () => data); zoomer.fit();
      const ag = $('[data-again]', pane);
      if (ag) ag.addEventListener('click', () => sendEndcapDialog(data, {
        title: 'Send ' + data.title + ' again', from: r.meta.from || r.meta.start, to: r.meta.until || r.meta.end,
        note: 'This sends the endcap exactly as it is here. The endcap screen is not changed.',
        async onSent(dt, names, label, sentAt) {
          const id = `archive:endcap:${Date.parse(sentAt)}`, meta = { ...r.meta, status: 'sent', sentAt, sentTo: names, from: dt.from, until: dt.to, at: sentAt };
          await saveArchive(id, meta, data);
          list.push({ id, meta }); open(id);
          toast(`Sent again to ${label} ✓`, 'ac');
        }
      }));
      $('[data-reuse]', pane).addEventListener('click', async () => {
        const ec = S.endcap, sentOne = r.meta.status === 'sent' || /^Sent to/.test(r.meta.reason || '');
        const busy = [...ec.shelves.flat(), ...ec.shelves2.flat()].length && !ec.items.every(i => i.sample);
        if (!confirm(`Put “${data.title}” on the endcap screen?${busy ? ' The endcap there now is saved first.' : ''}${sentOne ? ' The sent one stays in Sent endcaps as it is.' : ''}`)) return;
        if (busy) {
          try { const id = ec.archId || `archive:endcap:${Date.now()}`; await saveArchive(id, { kind: 'endcap', status: 'draft', title: ec.title, theme: ec.feed ? ec.feed.theme : '', start: ec.feed ? ec.feed.start : '', end: ec.feed ? ec.feed.end : '', items: new Set([...ec.shelves.flat(), ...ec.shelves2.flat()]).size, reason: 'Saved' }, clone({ ...ec, archId: undefined })); }
          catch (e) { toast('Could not save the endcap on screen, so nothing was changed. Check your internet and try again. ' + e.message); return; }
        }
        Object.assign(ec, clone(data));
        if (sentOne) delete ec.archId; else ec.archId = r.id; // keep saving into the same entry
        persist(); toast(`${data.title} is on the endcap ✓`); nav('#/endcap');
      });
    } else {
      const st = data;
      const side = (secs, label) => `<div class="hist-side"><div class="mut sm">${label}</div><div class="hist-secs">${secs.map((s, si) => `<div class="hist-sec" style="flex:${s.w}">${bayHTML(s, si, { gauge: false, nox: true })}</div>`).join('')}</div></div>`;
      pane.innerHTML = `<div class="hist-h"><div><h2>${esc(st.name)}</h2><div class="mut">${fmtDay(r.meta.day)} · ${st.aisles.length} aisles · view only · empty aisles hidden</div></div></div>
        <div class="hist-store">${st.aisles.filter(a => [...a.sides.A, ...a.sides.B].some(s => s.shelves.some(sh => sh.blocks.length))).map(a => `<div class="hist-aisle"><b>Aisle ${a.num}${a.name ? ' · ' + esc(a.name) : ''}</b>${side(a.sides.A, 'Side A')}${side(a.sides.B, 'Side B')}</div>`).join('')}
        ${endsOf(st).filter(e => e.rec && !e.rec.promo && e.rec.sides.A[0].shelves.some(sh => sh.blocks.length)).map(e => `<div class="hist-aisle"><b>${esc(e.title)}</b><div style="max-width:360px">${side(e.rec.sides.A, 'Endcap')}</div></div>`).join('')}
        ${islandsOf(st).filter(x => x.rec && Object.values(x.rec.sides).flat().some(s => s.shelves.some(sh => sh.blocks.length))).map(x => `<div class="hist-aisle"><b>${esc(x.title)}</b>${Object.entries(sideNames(x.it)).map(([q, l]) => side(x.rec.sides[q], l)).join('')}</div>`).join('')}
        ${st.cooler ? `<div class="hist-aisle"><b>Cooler</b>${side(st.cooler.doors, 'Doors')}</div>` : ''}
        ${st.multideck ? `<div class="hist-aisle"><b>Multideck</b>${side(st.multideck.sides.A, 'Side A')}</div>` : ''}</div>`;
    }
  }
  return { leave: dropZoom };
}
