export const WEEKDAYS = ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"];

export function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function addDays(date: Date, days: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

export const weekStart = (date: Date) => addDays(date, -((date.getDay() + 6) % 7));

export function calendarMonthWeeks(month: Date) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1, 12);
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0, 12);
  const weeks = [];
  for (let start = weekStart(first); start <= last; start = addDays(start, 7)) {
    weeks.push(WEEKDAYS.map((_, offset) => addDays(start, offset)));
  }
  return weeks;
}
