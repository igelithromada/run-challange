import { isStrengthActivity, recordActivityType } from "./activity";
import { parseActivityDate } from "./runData";

import { RUN_POINTS, type RunningPointsConfig } from "./runningPointsConfig";

const ranks = [
  { min: 100, name: "Legenda", tone: "legend" },
  { min: 60, name: "Elita", tone: "elite" },
  { min: 40, name: "Šampion", tone: "champion" },
  { min: 25, name: "Veterán", tone: "veteran" },
  { min: 15, name: "Vytrvalec", tone: "endurance" },
  { min: 10, name: "Aktivní sportovec", tone: "active" },
  { min: 5, name: "Sportovec", tone: "sport" },
  { min: 1, name: "Začátečník", tone: "beginner" },
] as const;

const DAY_MS = 86_400_000;
const pragueDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit",
});

export function scoringDay(date: Date) {
  const parts = pragueDate.formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find(item => item.type === type)?.value);
  return Date.UTC(part("year"), part("month") - 1, part("day")) / DAY_MS;
}

export type PointRun = { id: string; km?: number | string; repetitions?: number; timestamp?: unknown; type?: string; activityType?: string; deleting?: boolean };
export type RecordPoints = { distancePoints: number; consistencyPoints: number };

export function repsPerPoint(type: string) { return type === "kliky" ? 5 : 10; }

export function performancePoints(type: string, amount: number, rules = RUN_POINTS) {
  if (isStrengthActivity(type)) return Math.floor(amount / repsPerPoint(type));
  const points = runningDistancePoints(amount, rules);
  return type === "chůze" ? Math.round(points * 0.75) : points;
}

export function runningDistancePoints(km: number, rules = RUN_POINTS) {
  if (!Number.isFinite(km) || km < rules.minimumKm) return 0;
  return Math.round(rules.perKm * km * (1 + Math.min(km, rules.distanceBonusCapKm) / rules.distanceDivisor));
}


export function levelThreshold(level: number, rules = RUN_POINTS) {
  return rules.levelFactor * level * (level - 1);
}

export function calculatePointLedger(runs: readonly PointRun[], now = Date.now(), rules: RunningPointsConfig = RUN_POINTS) {
  const seen = new Set<string>();
  const eligible = runs.flatMap(run => {
    if (run.deleting || seen.has(run.id)) return [];
    const type = recordActivityType(run);
    const strength = isStrengthActivity(type);
    const reps = Number(run.repetitions);
    if (strength && (!Number.isInteger(reps) || reps < 1)) return [];
    if (!strength && type !== "běh" && type !== "chůze") return [];
    const km = strength ? 0 : Number(run.km);
    const date = parseActivityDate(run.timestamp);
    if (!Number.isFinite(km) || (!strength && km <= 0) || !date || date.getTime() > now) return [];
    seen.add(run.id);
    return [{ id: run.id, time: date.getTime(), day: scoringDay(date), km, reps, type }];
  }).sort((a, b) => a.time - b.time || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const records = new Map<string, RecordPoints>();
  let lastDay: number | undefined;
  let week: number | undefined;
  let weeklyDays = 0, dayKm = 0, pushups = 0, squats = 0;
  let currentDay: number | undefined;
  let counted = false;
  let distancePoints = 0, consistencyPoints = 0, balance = 0;

  function applyInactivity(untilDay: number) {
    if (lastDay === undefined) return;
    const periods = Math.floor((untilDay - lastDay) / rules.inactivityDays);
    balance *= (1 - rules.inactivityPercent / 100) ** periods;
  }

  for (const run of eligible) {
    if (run.day !== currentDay) {
      currentDay = run.day;
      const runWeek = Math.floor((run.day + 3) / 7);
      if (week !== runWeek) weeklyDays = 0;
      week = runWeek;
      dayKm = pushups = squats = 0;
      counted = false;
    }
    const before = run.type === "kliky" ? pushups : squats;
    dayKm += run.km;
    if (run.type === "kliky") pushups += run.reps;
    if (run.type === "dřepy") squats += run.reps;
    const earned = isStrengthActivity(run.type)
      ? performancePoints(run.type, before + run.reps, rules) - performancePoints(run.type, before, rules)
      : performancePoints(run.type, run.km, rules);
    let bonus = 0;
    if (!counted && (dayKm >= rules.minimumKm || pushups >= 10 || squats >= 20)) {
      counted = true;
      bonus = rules.weeklyBonuses[weeklyDays++] ?? 0;
    }
    if (earned || bonus || counted) {
      if (lastDay !== run.day) applyInactivity(run.day);
      lastDay = run.day;
    }
    if (!earned && !bonus) continue;
    distancePoints += earned;
    consistencyPoints += bonus;
    balance += earned + bonus;
    records.set(run.id, { distancePoints: earned, consistencyPoints: bonus });
  }

  return { distancePoints, consistencyPoints, balance, lastDay: lastDay ?? null, records };
}

export function scorePointLedger(ledger: ReturnType<typeof calculatePointLedger>, now = Date.now(), rules: RunningPointsConfig = RUN_POINTS) {
  const { distancePoints, consistencyPoints, records, lastDay } = ledger;
  const periods = lastDay === null ? 0 : Math.max(0, Math.floor((scoringDay(new Date(now)) - lastDay) / rules.inactivityDays));
  const total = Math.round(ledger.balance * (1 - rules.inactivityPercent / 100) ** periods);
  const deducted = distancePoints + consistencyPoints - total;
  const level = Math.floor((1 + Math.sqrt(1 + 4 * total / rules.levelFactor)) / 2);
  const rank = ranks.find(item => level >= item.min) ?? ranks[ranks.length - 1];
  return { rules, distancePoints, consistencyPoints, deducted, total, level, levelStart: levelThreshold(level, rules),
    nextLevelAt: levelThreshold(level + 1, rules), rank, records };
}

export function activityPoints(runs: readonly PointRun[], now = Date.now(), rules: RunningPointsConfig = RUN_POINTS) {
  return scorePointLedger(calculatePointLedger(runs, now, rules), now, rules);
}

export type ActivityPoints = ReturnType<typeof activityPoints>;
