import { activityAmount } from "./activity";
import { addDays, localDateKey, WEEKDAYS, weekStart } from "./calendarDates";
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

export function weeklyProgress(runs: ChartRun[], date: Date, now = Date.now()) {
  const week = weekStart(new Date(date.getFullYear(), date.getMonth(), date.getDate()));
  const nextWeek = addDays(week, 7);
  const empty: ProgressTotals = { amount: 0, minutes: 0, count: 0, completeTime: true };
  const totals = { ...empty };
  const days = WEEKDAYS.map((_, index) => ({ ...empty, date: addDays(week, index) }));
  const byDate = new Map(days.map(day => [localDateKey(day.date), day]));

  function addActivity(target: ProgressTotals, amount: number, minutes: number) {
    target.amount += amount;
    target.minutes += minutes;
    target.count++;
    target.completeTime &&= minutes > 0;
  }

  for (const run of runs) {
    const time = parseActivityDate(run.timestamp);
    const amount = activityAmount(run);
    if (!time || time < week || time >= nextWeek || +time > now || amount <= 0) continue;
    const day = byDate.get(localDateKey(time));
    if (!day) continue;
    const rawMinutes = Number(run.minuty);
    const minutes = Number.isFinite(rawMinutes) && rawMinutes > 0 ? rawMinutes : 0;
    addActivity(day, amount, minutes);
    addActivity(totals, amount, minutes);
  }

  return { days, totals };
}
