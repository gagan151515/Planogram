// The columns of the Future ideas board. A card follows its reminder date until someone moves it by hand.
export const COLS = [['now', 'This month'], ['next', 'Next'], ['later', 'Later'], ['done', 'Done']];
const month = day => +day.slice(0, 4) * 12 + +day.slice(5, 7);

export function colOf(x, today) {
  if (x.done) return 'done';
  if (x.col) return x.col;
  if (!x.remind) return 'later';
  const m = month(x.remind) - month(today);
  return m <= 0 ? 'now' : m === 1 ? 'next' : 'later';
}

// Put x in a column, above the idea `before`, or at the end without one. The list order is the order on the board.
export function place(list, x, col, before, today) {
  if (col === 'done') { if (!x.done) x.doneOn = today; x.done = true; } else { x.done = false; x.col = col; delete x.doneOn; }
  list.splice(list.indexOf(x), 1);
  const i = before ? list.indexOf(before) : -1;
  list.splice(i < 0 ? list.length : i, 0, x);
}
