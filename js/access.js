// What the signed-in person may open: a level per section (the address of the section without #/), and which stores.
// This only decides what the website shows. The database keeps the same rules (supabase/users.sql), so change both together.
export const SEE = 1, COMMENT = 2, EDIT = 3;
// The levels a section has: only prices have comments, and there is nothing to edit in Products and Sales reports.
export const LEVELS = { plans: [0, SEE, EDIT], endcap: [0, SEE, EDIT], prices: [0, SEE, COMMENT, EDIT], items: [0, SEE], reports: [0, SEE], ideas: [0, SEE, EDIT], users: [0, EDIT] };
const ALL = { ...Object.fromEntries(Object.entries(LEVELS).map(([k, l]) => [k, l.at(-1)])), users: 0 }; // Users: only the owner, until the owner gives it to someone
// The user types to start with. The owner changes them on the Users page (setTypes).
export const TYPES = {
  'Store manager': { plans: SEE },
  'Grocery team': { items: SEE, reports: SEE },
  'Produce team': { prices: EDIT },
  Planner: { plans: EDIT, endcap: EDIT, items: SEE, reports: SEE },
  'All sections': ALL,
};
export const OWN_STORE = new Set(['Store manager']); // types that ask which stores
export function setTypes(list) {
  Object.keys(TYPES).forEach(k => delete TYPES[k]); OWN_STORE.clear();
  list.forEach(t => { TYPES[t.name] = t.access; if (t.own) OWN_STORE.add(t.name); });
}
// A person who got the Users page on top keeps the name of their type.
const same = (a, b, top) => Object.keys(LEVELS).every(k => (a[k] || 0) === (b[k] || 0) || (top && k === 'users' && !a.users));
export const typeOf = access => { const l = Object.keys(TYPES); return l.find(t => same(TYPES[t], access)) || l.find(t => same(TYPES[t], access, true)) || 'Own choice'; };

let who = { owner: false, access: ALL, stores: null, old: true };
// A staff row from before supabase/users.sql has no access yet: everything, as it was.
export const setAccess = row => { who = { owner: !!row.owner, access: row.access || ALL, stores: row.stores || null, old: !row.access }; };
export const notSetUp = () => who.old;
export const isOwner = () => who.owner;
export const can = (section, level = SEE) => who.owner || (who.access[section] || 0) >= level;
export const canStore = (id, level = SEE) => can('plans', level) && (who.owner || !who.stores || who.stores.includes(id));
export const seesSales = () => can('items') || can('reports') || can('plans', EDIT);
// May this person save this row of planogram_docs?
export const canSave = id => (id === 'settings' ? ['plans', 'endcap', 'ideas'].some(s => can(s, EDIT)) : id.startsWith('store:') ? canStore(id.slice(6), EDIT) : can(id, EDIT));
