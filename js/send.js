import { icon } from './icons.js';
// Sending an endcap by email: used by the endcap screen (Send) and by History (Send again).
// The site only queues the email; your Google script (apps-script/EndcapPush.gs) sends it from your account.
import { remote, queueMail, mailStatus } from './storage.js';
import { ecViewHTML, ecViewImage, isSign } from './ecview.js';
import { state, itemW } from './data.js';
import { esc, $, $$, toast, dialog } from './util.js';

const fmtDate = d => { if (!d) return ''; const t = new Date(d + 'T12:00'); return isNaN(t) ? d : t.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); };

// opts: { from, to, title, note, confirmMore, onSent(dt, names, label) }
export function sendEndcapDialog(ec, opts = {}) {
  const S = state();
  const HO = { id: 'ho', name: 'Head Office', region: 'Grocery buyer' };
  const all = [...S.stores, HO];
  const pick = new Set(all.map(s => s.id));
  const d0 = new Date(); d0.setDate(d0.getDate() + ((8 - d0.getDay()) % 7 || 7));
  const d1 = new Date(d0); d1.setDate(d1.getDate() + 27);
  const iso = d => d.toISOString().slice(0, 10);
  const from0 = opts.from || iso(d0), to0 = opts.to || iso(d1);
  const label = () => { const st = [...pick].filter(id => id !== 'ho').length; return `${st} store${st === 1 ? '' : 's'}${pick.has('ho') ? ' + Head Office' : ''}`; };
  dialog(`<h2>${esc(opts.title || 'Send ' + ec.title)}</h2><div class="mut" style="font-size:15px;margin-bottom:12px">Everyone ticked gets an email with this picture of both endcaps and the list of items, sent from your Google account.</div>
    <div class="send-grid"><div>
      <div data-list>${all.map(s => `<button class="srow" data-id="${s.id}"><span class="chk on">✓</span><span style="flex:1;font-size:15px">${esc(s.name)}</span>${s.region ? `<span class="mut" style="font-size:13px">${esc(s.region)}</span>` : ''}</button>`).join('')}</div>
      <div style="display:flex;gap:12px;margin:14px 0 0"><label style="flex:1"><div class="mut" style="font-size:13px">Runs from</div><input class="field" type="date" value="${from0}" data-from style="margin-top:4px"></label><label style="flex:1"><div class="mut" style="font-size:13px">To</div><input class="field" type="date" value="${to0}" data-to style="margin-top:4px"></label></div>
    </div><div><div class="mut" style="font-size:13px;margin-bottom:6px">What the stores will see</div><div class="send-pv" data-pv>${ecViewHTML(ec, 250)}</div></div></div>
    <div class="foot"><span class="mut" style="font-size:12px;max-width:300px" data-note>${remote ? esc(opts.note || '') : 'Emails need the shared database. This copy only works in this browser.'}</span><span class="row"><button class="pill flat" data-x>${icon('x')} Cancel</button><button class="pill ac" data-ok>${icon('send')} Send to ${label()}</button></span></div>`, (d, close) => {
    const ok = $('[data-ok]', d), note = $('[data-note]', d);
    // A shelf wider than the endcap can't be sent: stores would get a picture that doesn't match the real shelf.
    const KK = Object.fromEntries((ec.items || []).map(i => [i.key, i]));
    const over = [ec.shelves, ec.shelves2].flatMap((rows, c) => (rows || []).map((row, ri) => { const used = row.map(k => KK[k]).filter(Boolean).reduce((t, it) => t + itemW(it) * (it.f || 1), 0); return used > ec.w + .01 ? `Endcap ${c + 1} · shelf ${ri + 1} (${Math.round(used / ec.w * 100)}%)` : null; }).filter(Boolean));
    const blocked = () => { if (!over.length) return false; ok.disabled = true; ok.innerHTML = `${icon('x')} Can't send yet`; return true; };
    if (over.length) {
      $('[data-list]', d).parentElement.insertAdjacentHTML('beforeend', `<div class="send-block">${icon('triangle-alert')}<div><b>Can't send yet: ${over.length === 1 ? 'this shelf is' : 'these shelves are'} too full</b><br>${over.map(esc).join('<br>')}<br>Take a facing off or move an item to another shelf so it fits, then send.</div></div>`);
      $$('[data-test]', d).forEach(b => { b.disabled = true; });
      blocked();
    }
    $$('.srow', d).forEach(r => r.addEventListener('click', () => {
      const id = r.dataset.id; pick.has(id) ? pick.delete(id) : pick.add(id);
      $('.chk', r).classList.toggle('on', pick.has(id)); $('.chk', r).textContent = pick.has(id) ? '✓' : '';
      ok.innerHTML = `${icon('send')} Send to ${label()}`; ok.disabled = !pick.size; blocked();
    }));
    $('[data-x]', d).addEventListener('click', close);
    const dates = () => { const from = $('[data-from]', d).value, to = $('[data-to]', d).value; if (from && to && to < from) { toast('The end date is before the start date.'); return null; } return { from, to }; };
    async function mail(to, test, dt) {
      const img = await ecViewImage(ec);
      const K = Object.fromEntries(ec.items.map(i => [i.key, i]));
      const items = [ec.shelves, ec.shelves2].flatMap((rows, c) => (rows || []).flatMap((row, ri) => row.filter(k => K[k] && !isSign(K[k])).map(k => { const it = K[k]; return { endcap: c + 1, shelf: ri + 1, brand: it.brand || '', name: it.name || '', size: it.size || '', plu: it.plu || '', f: it.f || 1, s: it.s || 1 }; })));
      const id = `outbox:${Date.now()}`;
      await queueMail(id, { status: 'queued', test, to, title: ec.title, from: dt.from, until: dt.to, subject: `${test ? 'TEST · ' : ''}Endcap: ${ec.title} · runs ${fmtDate(dt.from)} – ${fmtDate(dt.to)}`, items, image: img.split(',')[1], at: new Date().toISOString() });
      watchMail(id, test ? 'The test email' : 'The endcap email');
      return id;
    }
    ok.addEventListener('click', async () => {
      const dt = dates(); if (!dt) return;
      if (!confirm(`Email ${ec.title} to ${label()} now?${opts.confirmMore ? '\n\n' + opts.confirmMore : ''}`)) return;
      ok.disabled = true; note.textContent = 'Making the picture and sending…';
      const names = all.filter(s => pick.has(s.id)).map(s => s.name), lab = label();
      try {
        if (remote) await mail([...pick], false, dt);
        if (opts.onSent) await opts.onSent(dt, names, lab);
      } catch (err) { ok.disabled = false; note.textContent = 'Could not send: ' + err.message; return; }
      close();
    });
  });
}

// Tell the person when the Google script has actually emailed it (it checks every minute).
export function watchMail(id, what) {
  let n = 0;
  const t = setInterval(async () => {
    n++;
    try {
      const doc = await mailStatus(id);
      if (doc && doc.status === 'sent') { clearInterval(t); toast(`${what} was sent ✓`, 'ac'); }
      else if (doc && doc.status === 'failed') { clearInterval(t); toast(`${what} could not be sent: ${doc.note || 'unknown problem'}`); }
    } catch (e) { /* try again next time */ }
    if (n > 24) { clearInterval(t); toast(`${what} is still waiting for your Google script. Check that setup was run with the latest code.`); }
  }, 10000);
}
