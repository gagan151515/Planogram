// Which endcaps were sent, and getting a lost one back from its email. No page parts here, so the tests can load it.
import { itemFromRow } from './formsheet.js';
import { clone } from './util.js';

export const isSent = r => r.meta.status === 'sent' || /^Sent to/.test(r.meta.reason || '');

// Every endcap email that went out is one entry (store planograms use the same outbox and have none). These have none: until 2026-12-31 sending an edited endcap wrote over its earlier entry.
export const mailTime = m => +m.id.slice('outbox:'.length);
export const lostSends = (mails, list) => mails.filter(m => !m.data.test && m.data.kind !== 'planogram' && !list.some(r => r.id === `archive:endcap:${mailTime(m)}` || (isSent(r) && Math.abs(Date.parse(r.meta.sentAt || r.meta.at) - mailTime(m)) < 3 * 60e3)));

// The endcap as that email listed it. The signs, sizes and photos are not in the email: they come from `base`, another copy of the same endcap.
export function fromMail(mail, base) {
  const b = base || { sign: mail.title, sign2: mail.title, w: 121.92, eye: [], shelves: [], shelves2: [], items: [], feed: null };
  const byPlu = Object.fromEntries(b.items.filter(i => i.plu).map(i => [i.plu, i])), signs = b.items.filter(i => i.kind === 'sign');
  const n = Math.max(b.shelves.length, ...mail.items.map(i => i.shelf)), items = {};
  const caps = [1, 2].map(() => Array.from({ length: n }, () => []));
  mail.items.forEach(m => {
    const it = { ...(byPlu[m.plu] || itemFromRow({ plu: m.plu, brand: m.brand, desc: m.name, size: m.size })), name: m.name, brand: m.brand, size: m.size, f: m.f, s: m.s };
    items[it.key] = it;
    caps[m.endcap - 1][m.shelf - 1].push(it.key);
  });
  [b.shelves, b.shelves2].forEach((rows, c) => rows.forEach((row, ri) => row.forEach((k, i) => { if (signs.some(s => s.key === k)) caps[c][ri].splice(i, 0, k); })));
  return { ...clone(b), title: mail.title, shelves: caps[0], shelves2: caps[1], items: [...clone(signs), ...Object.values(items)] };
}
