// Where layouts are saved.
// GUESS: for now everything is saved in this browser (localStorage), like the old planner.
// Shared storage for all 6 stores is still to be decided; replace these two functions
// with calls to that backend (for example Supabase or a Google Sheet) when it is chosen.
const KEY = 'planogram.v1';
let memory = null; // fallback when localStorage is blocked (private mode, sandboxed frames)

export function loadState() {
  try { const t = localStorage.getItem(KEY); return t ? JSON.parse(t) : memory; } catch (e) { return memory; }
}
export function saveState(s) {
  const t = JSON.stringify(s);
  memory = JSON.parse(t);
  try { localStorage.setItem(KEY, t); return true; } catch (e) { return false; }
}
export function resetState() { memory = null; try { localStorage.removeItem(KEY); } catch (e) {} }
