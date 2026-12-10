/** Christmas includes Three Kings' Day, using the visitor's local calendar. */
export function isChristmasSeason(date = new Date()) {
  const month = date.getMonth();
  return month === 11 || (month === 0 && date.getDate() <= 6);
}

export function nextLocalMidnight(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
}
