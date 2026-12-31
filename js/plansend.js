// Preview & send on a store planogram: shows the PDF the store will get, and emails exactly that file with a picture.
// The site only queues the email; the Google script (apps-script/EndcapPush.gs) sends it.
import { icon } from './icons.js';
import { remote, queueMail } from './storage.js';
import { P, state, widthOf, goodsReady, goodsState, salesWhen, salesWeeks, PIDS } from './data.js';
import { carried } from './goods.js';
import { placedIn } from './fixtures.js';
import { partsOf } from './fitplan.js';
import { loadLibrary } from './products.js';
import { itemsOn, offPlan, drawPlan, planPdf } from './planpdf.js';
import { watchMail } from './send.js';
import { esc, $, $$, toast, dialog, localDay } from './util.js';

const fmtDate = d => new Date(d + 'T12:00').toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' });
const base64 = uri => uri.slice(uri.indexOf(',') + 1);

// o: { st, title, secs, secsEl: the shelves on the screen, flow, scope: what the shelves are for (js/goods.js), names: [section names], save() }
export async function sendPlanDialog({ st, title, secs, secsEl, flow, scope, names, save }) {
  const store = state().stores.indexOf(st), rows = itemsOn(secs, flow, widthOf).filter(r => P[r.id]);
  if (!rows.length) { toast('There is nothing on these shelves yet', 'ac'); return; }
  if (goodsState === 'loading') toast('One moment, the products list is still loading');
  await goodsReady;
  // without the list every item would look like a new listing
  if (goodsState !== 'ready') { toast('The products list did not load, so the PDF can\'t say what is listed. Reload the page and try again.'); return; }
  const lib = Object.fromEntries((await loadLibrary()).map(p => [p.id, p])), pluOf = p => p.plu || lib[p.id] && lib[p.id].plu || '';
  const isNew = id => !carried(P[id], store);
  const all = [{ id: st.id, name: st.name }, { id: 'ho', name: 'Head Office' }], to = new Set(all.map(s => s.id));
  const off = offPlan(PIDS.map(id => P[id]), rows.map(r => P[r.id]), new Set([...placedIn(st, widthOf), ...rows.map(r => r.id)]), store);
  let out = new Set(off.filter(g => g.ok).flatMap(g => g.items.map(p => p.id)));
  const gone = () => off.flatMap(g => g.items).filter(p => out.has(p.id));
  const bare = partsOf(st, scope).filter(u => u.on && !u.secs.some(s => s.shelves.some(sh => sh.blocks.length))).map(u => u.title);
  const label = () => all.filter(s => to.has(s.id)).map(s => s.name).join(' + ');
  dialog(`<h2>Preview and send: ${esc(title)}</h2>
    <div class="plan-send"><div class="ps-l">
      <div class="mut">Email it to</div>${all.map(s => `<button class="srow" data-id="${s.id}" aria-pressed="true"><span class="chk on">✓</span><span style="flex:1;font-size:15px">${esc(s.name)}</span></button>`).join('')}
      <label class="ps-by"><span class="mut">Set up by (optional)</span><input class="field" type="date" min="${localDay()}" data-by></label>
      <h3 class="pd-h">Delisted items <span data-offn></span></h3>
      <div class="mut pd-note">${off.length ? `${esc(st.name)} sells these now, but they have no place on its planograms. Check the list: the PDF tells the store to stop carrying what is ticked. Only categories on this planogram are listed.` : `Everything ${esc(st.name)} sells of these categories has a place on its planograms.`}</div>
      ${off.length && bare.length ? `<div class="pd-warn">${esc(bare.slice(0, 3).join(', '))}${bare.length > 3 ? ` and ${bare.length - 3} more` : ''} ${bare.length > 1 ? 'are' : 'is'} still empty. Untick what will go there.</div>` : ''}
      <div class="pd-list">${off.map((g, i) => `<details><summary><input type="checkbox" data-cat="${i}" aria-label="All of ${esc(g.cat)}"><span><b>${esc(g.cat)}</b><i class="mut">${g.on} of ${g.all} have a place${g.ok ? '' : '. Not ticked: the rest may be planned on another shelf'}</i></span><em data-catn="${i}"></em></summary>
        ${g.items.map(p => `<label><input type="checkbox" data-off="${esc(p.id)}"><span>${esc(p.name)}<i class="mut">${(p.units[store] / salesWeeks()).toFixed(1)} sold a week</i></span></label>`).join('')}</details>`).join('')}</div>
    </div><iframe class="ps-pdf" aria-label="The PDF the store will get"></iframe></div>
    <div class="foot"><span class="mut" style="font-size:13px" data-note></span><span class="row"><button class="pill flat" data-x>${icon('x')} Cancel</button><button class="pill ac" data-ok disabled>${icon('send')} Send</button></span></div>`, (d, close) => {
    d.classList.add('ps-dlg');
    const ok = $('[data-ok]', d), note = $('[data-note]', d), frame = $('.ps-pdf', d), date = localDay();
    const NOTE = remote ? 'The store gets this PDF and the picture on its first page.' : 'Emails need the shared database. This copy only works in this browser.';
    let art = null, doc = null, url = '', turn = 0, timer = 0, sending = false, tried = { what: '', id: '' };
    const draw = () => {
      $('[data-offn]', d).textContent = out.size;
      off.forEach((g, i) => { const n = g.items.filter(p => out.has(p.id)).length, box = $(`[data-cat="${i}"]`, d); box.checked = n === g.items.length; box.indeterminate = n > 0 && !box.checked; $(`[data-catn="${i}"]`, d).textContent = `${n} of ${g.items.length}`; });
      $$('[data-off]', d).forEach(b => { b.checked = out.has(b.dataset.off); });
      ok.innerHTML = `${icon('send')} Send${to.size ? ' to ' + esc(label()) : ''}`; ok.disabled = !remote || !doc || !to.size || sending;
    };
    const make = async () => {
      const mine = ++turn; doc = null; draw(); note.textContent = 'Making the PDF…';
      try {
        art = art || await drawPlan({ secsEl, rows, P, names, isNew });
        const by = $('[data-by]', d).value, made = await planPdf({ store: st.name, title, date: fmtDate(date), by: by && fmtDate(by), when: salesWhen(), names, rows, P, pluOf, isNew, off: gone(), art });
        if (mine !== turn || !d.isConnected) return;
        doc = made; URL.revokeObjectURL(url); url = URL.createObjectURL(doc.output('blob'));
        frame.src = url + '#view=FitH&navpanes=0'; note.textContent = NOTE;
      } catch (e) { console.error(e); if (mine === turn) note.textContent = 'The PDF could not be made: ' + e.message; }
      draw();
    };
    const again = () => { doc = null; turn++; draw(); clearTimeout(timer); timer = setTimeout(make, 350); };
    $$('.srow', d).forEach(r => r.addEventListener('click', () => { const id = r.dataset.id, on = !to.has(id); on ? to.add(id) : to.delete(id); r.setAttribute('aria-pressed', on); $('.chk', r).classList.toggle('on', on); $('.chk', r).textContent = on ? '✓' : ''; draw(); }));
    const tick = (ids, on) => { out = new Set(on ? [...out, ...ids] : [...out].filter(id => !ids.includes(id))); again(); };
    $$('[data-off]', d).forEach(b => b.addEventListener('change', () => tick([b.dataset.off], b.checked)));
    $$('[data-cat]', d).forEach(b => b.addEventListener('change', () => tick(off[b.dataset.cat].items.map(p => p.id), b.checked)));
    $('[data-by]', d).addEventListener('change', again);
    $('[data-x]', d).addEventListener('click', close);
    ok.addEventListener('click', async () => {
      if (!confirm(`Email the ${title} planogram to ${label()} now?${out.size ? `\n\nIt tells the store to stop carrying ${out.size} ${out.size === 1 ? 'item' : 'items'}.` : ''}`)) return;
      sending = true; draw(); note.textContent = 'Sending…';
      const by = $('[data-by]', d).value, fresh = new Set(rows.filter(r => isNew(r.id)).map(r => r.id)).size;
      const mail = { status: 'queued', kind: 'planogram', to: [...to], title: `${title}, ${st.name}`, by, counts: { listed: new Set(rows.map(r => r.id)).size - fresh, fresh, off: out.size }, subject: `Planogram: ${title} · ${st.name}`,
        // both files sit in `image`, the part done_endcap_mail drops once the email went out
        image: { jpg: base64(art.cover.toDataURL('image/jpeg', .88)), pdf: base64(doc.output('datauristring')) } };
      const what = JSON.stringify([mail.to, by, [...out]]);
      if (tried.what !== what) tried = { what, id: `outbox:${Date.now()}` }; // pressing Send again after a lost connection queues it once
      try { await queueMail(tried.id, { ...mail, at: new Date().toISOString() }); }
      catch (err) { sending = false; draw(); note.textContent = 'Nothing was sent. Check your internet and press Send again. ' + err.message; return; }
      watchMail(tried.id, 'The planogram email'); save(); close(); toast(`${title} is on its way to ${label()}`, 'ac');
    });
    make();
  });
}
