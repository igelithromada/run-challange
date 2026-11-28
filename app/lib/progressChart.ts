import { activityAmount } from "./activity";
import { addDays, localDateKey, weekStart } from "./calendarDates";
import { parseActivityDate } from "./runData";

export type ChartRun = {
  id: string;
  type?: string;
  activityType?: string;
  repetitions?: number;
  km: number | string;
  minuty: number | string;
  timestamp?: unknown;
};

export type ProgressTotals = { amount: number; minutes: number; count: number; completeTime: boolean };
type ProgressWeek = ProgressTotals & { key: string; from: Date; to: Date };

export function weeklyProgress(runs: ChartRun[], from: string, to: string, now = Date.now()) {
  const weeks: ProgressWeek[] = [];
  const empty: ProgressTotals = { amount: 0, minutes: 0, count: 0, completeTime: true };
  const totals = { ...empty };
  const start = new Date(from + "T00:00:00");
  const end = new Date(Math.min(Date.parse(to + "T23:59:59.999"), now));
  if (!(start <= end)) return { weeks, totals };

  function addActivity(target: ProgressTotals, amount: number, minutes: number) {
    target.amount += amount;
    target.minutes += minutes;
    target.count++;
    target.completeTime &&= minutes > 0;
  }

  const byWeek = new Map<string, ProgressTotals>();
  for (const run of runs) {
    const date = parseActivityDate(run.timestamp);
    const amount = activityAmount(run);
    if (!date || date < start || date > end || amount <= 0) continue;
    const first = weekStart(date);
    const key = localDateKey(first);
    let week = byWeek.get(key);
    if (!week) {
      week = { ...empty };
      byWeek.set(key, week);
    }
    const rawMinutes = Number(run.minuty);
    const minutes = Number.isFinite(rawMinutes) && rawMinutes > 0 ? rawMinutes : 0;
    addActivity(week, amount, minutes);
    addActivity(totals, amount, minutes);
  }

  if (!totals.count) return { weeks, totals };
  for (let monday = weekStart(start); monday <= end; monday = addDays(monday, 7)) {
    const key = localDateKey(monday);
    const amounts = byWeek.get(key) ?? empty;
    const sunday = addDays(monday, 6);
    weeks.push({ ...amounts, key, from: monday < start ? start : monday, to: sunday > end ? end : sunday });
  }
  return { weeks, totals };
}
