import { icon } from './icons.js';
// Sending an endcap by email: used by the endcap screen (Send) and by History (Send again).
// The site only queues the email; your Google script (apps-script/EndcapPush.gs) sends it from your account.
import { remote, queueMail, mailStatus } from './storage.js';
import { ecViewHTML, ecViewImage, isSign } from './ecview.js';
import { state } from './data.js';
import { fetchFeed, vendorsOf, keyOf } from './formsheet.js';
import { esc, $, $$, toast, dialog, localDay } from './util.js';

const fmtDate = d => { if (!d) return ''; const t = new Date(d + 'T12:00'); return isNaN(t) ? d : t.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); };

// opts: { from, to, title, note, confirmMore, onSent(dt, names, label, sentAt) }
export function sendEndcapDialog(ec, opts = {}) {
  const S = state();
  const HO = { id: 'ho', name: 'Head Office', region: 'Grocery buyer' };
  const all = [...S.stores, HO];
  const pick = new Set(all.map(s => s.id));
  const d0 = new Date(); d0.setDate(d0.getDate() + ((8 - d0.getDay()) % 7 || 7));
  const d1 = new Date(d0); d1.setDate(d1.getDate() + 27);
  const from0 = opts.from || localDay(d0), to0 = opts.to || localDay(d1);
  const label = () => { const st = [...pick].filter(id => id !== 'ho').length; return `${st} store${st === 1 ? '' : 's'}${pick.has('ho') ? ' + Head Office' : ''}`; };
  dialog(`<h2>${esc(opts.title || 'Send ' + ec.title)}</h2><div class="mut" style="font-size:15px;margin-bottom:12px">Everyone ticked gets an email with this picture of both endcaps and the list of items, sent from your Google account.</div>
    <div class="send-grid"><div>
      <div data-list>${all.map(s => `<button class="srow" data-id="${s.id}"><span class="chk on">✓</span><span style="flex:1;font-size:15px">${esc(s.name)}</span>${s.region ? `<span class="mut" style="font-size:13px">${esc(s.region)}</span>` : ''}</button>`).join('')}</div>
      <div style="display:flex;gap:12px;margin:14px 0 0"><label style="flex:1"><div class="mut" style="font-size:13px">Runs from</div><input class="field" type="date" value="${from0}" data-from style="margin-top:4px"></label><label style="flex:1"><div class="mut" style="font-size:13px">To</div><input class="field" type="date" value="${to0}" data-to style="margin-top:4px"></label></div>
    </div><div><div class="mut" style="font-size:13px;margin-bottom:6px">What the stores will see</div><div class="send-pv" data-pv>${ecViewHTML(ec, 250)}</div></div></div>
    <div class="foot"><span class="mut" style="font-size:12px;max-width:300px" data-note>${remote ? esc(opts.note || '') : 'Emails need the shared database. This copy only works in this browser.'}</span><span class="row"><button class="pill flat" data-x>${icon('x')} Cancel</button><button class="pill ac" data-ok>${icon('send')} Send to ${label()}</button></span></div>`, (d, close) => {
    const ok = $('[data-ok]', d), note = $('[data-note]', d), note0 = note.textContent;
    $$('.srow', d).forEach(r => r.addEventListener('click', () => {
      const id = r.dataset.id; pick.has(id) ? pick.delete(id) : pick.add(id);
      $('.chk', r).classList.toggle('on', pick.has(id)); $('.chk', r).textContent = pick.has(id) ? '✓' : '';
      ok.innerHTML = `${icon('send')} Send to ${label()}`; ok.disabled = !pick.size;
      note.textContent = pick.size ? note0 : 'Tick at least one store to send to.';
    }));
    $('[data-x]', d).addEventListener('click', close);
    const dates = () => { const from = $('[data-from]', d).value, to = $('[data-to]', d).value; if (!from || !to) { toast('Pick both dates first.'); return null; } if (to < localDay()) { toast('The end date has already passed.'); return null; } if (to < from) { toast('The end date is before the start date.'); return null; } return { from, to }; };
    let tried = {}; // pressing Send again after a lost connection uses the same id, so the email is queued once
    async function mail(to, test, dt) {
      const V = vendorsOf(await fetchFeed(), ec.feed && ec.feed.id); // read now, so endcaps made before this column get it too
      const img = await ecViewImage(ec);
      const K = Object.fromEntries(ec.items.map(i => [i.key, i]));
      const items = [ec.shelves, ec.shelves2].flatMap((rows, c) => (rows || []).flatMap((row, ri) => row.filter(k => K[k] && !isSign(K[k])).map(k => { const it = K[k]; return { endcap: c + 1, shelf: ri + 1, brand: it.brand || '', name: it.name || '', size: it.size || '', plu: it.plu || '', vendor: V[k] || V[keyOf({ plu: it.plu, brand: it.brand, desc: it.name })] || '', f: it.f || 1, s: it.s || 1 }; })));
      const what = JSON.stringify([to, test, dt]);
      if (tried.what !== what) tried = { what, id: `outbox:${Date.now()}` };
      const id = tried.id;
      await queueMail(id, { status: 'queued', test, to, title: ec.title, from: dt.from, until: dt.to, subject: `${test ? 'TEST · ' : ''}Endcap: ${ec.title} · runs ${fmtDate(dt.from)} – ${fmtDate(dt.to)}`, items, image: img.split(',')[1], at: new Date().toISOString() });
      watchMail(id, test ? 'The test email' : 'The endcap email');
      return id;
    }
    ok.addEventListener('click', async () => {
      const dt = dates(); if (!dt) return;
      if (!confirm(`Email ${ec.title} to ${label()} now?${opts.confirmMore ? '\n\n' + opts.confirmMore : ''}`)) return;
      ok.disabled = true; ok.innerHTML = `<span class="spinner" aria-hidden="true"></span> Sending…`; note.textContent = 'Making the picture and sending it. This takes a few seconds.';
      const names = all.filter(s => pick.has(s.id)).map(s => s.name), lab = label();
      let sentAt = new Date().toISOString();
      try {
        if (remote) sentAt = new Date(+(await mail([...pick], false, dt)).slice('outbox:'.length)).toISOString(); // the email's own time: js/history.js matches on it
      } catch (err) { ok.disabled = false; ok.innerHTML = `${icon('send')} Send to ${label()}`; note.textContent = 'Nothing was sent. Check your internet and press Send again. ' + err.message; return; }
      try { if (opts.onSent) await opts.onSent(dt, names, lab, sentAt); }
      catch (err) { ok.remove(); $('[data-x]', d).textContent = 'Close'; note.textContent = 'The email is on its way, so there is no need to send it again. History could not be updated: ' + err.message; return; }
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
