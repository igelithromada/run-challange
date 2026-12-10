import { ACTIVITY_TYPES } from "./activity";
import type { ActivityType } from "../types";
export const RUN_POINT_FIELDS = [
  { key: "minimumKm", label: "Bodovaná vzdálenost od (km)", min: 0.1, max: 100, step: 0.1 },
  { key: "perKm", label: "Základní body za kilometr", min: 1, max: 100, step: 1 },
  { key: "distanceBonusCapKm", label: "Bonus za délku roste do (km)", min: 0, max: 1000, step: 1 },
  { key: "distanceDivisor", label: "Dělitel bonusu za délku", min: 1, max: 1000, step: 1 },
  { key: "inactivityDays", label: "Interval odečtu (dny)", min: 1, max: 365, step: 1 },
  { key: "inactivityPercent", label: "Odečet za interval (%)", min: 0, max: 100, step: 1 },
  { key: "levelFactor", label: "Koeficient úrovní", min: 1, max: 10_000, step: 1 },
] as const;

export const MAX_DAILY_BONUS = 1000;

type RuleNumbers = Record<(typeof RUN_POINT_FIELDS)[number]["key"], number>;
export type RunningPointsConfig = RuleNumbers & { activeTypes: readonly ActivityType[]; weeklyBonuses: readonly number[] };

export const RUN_POINTS: RunningPointsConfig = {
  minimumKm: 1,
  perKm: 5,
  distanceBonusCapKm: 20,
  distanceDivisor: 60,
  activeTypes: ACTIVITY_TYPES,
  weeklyBonuses: [0, 5, 5, 10, 15, 20, 25],
  inactivityDays: 30,
  inactivityPercent: 10,
  levelFactor: 50,
};

export function parseRunningPointsConfig(input: unknown): RunningPointsConfig | null {
  if (!input || typeof input !== "object") return null;
  const values = input as Record<string, unknown>;
  const rules = { ...RUN_POINTS };
  for (const { key, min, max, step } of RUN_POINT_FIELDS) {
    const value = values[key];
    if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max ||
        Math.abs(value / step - Math.round(value / step)) > 1e-8) return null;
    rules[key] = value;
  }
  if (values.activeTypes !== undefined) {
    const active = values.activeTypes;
    if (!Array.isArray(active) || active.some(type => !ACTIVITY_TYPES.includes(type))) return null;
    rules.activeTypes = ACTIVITY_TYPES.filter(type => active.includes(type));
  }
  const bonuses = values.weeklyBonuses;
  if (!Array.isArray(bonuses) || bonuses.length !== 7 || bonuses[0] !== 0 ||
      bonuses.some(bonus => !Number.isInteger(bonus) || bonus < 0 || bonus > MAX_DAILY_BONUS)) return null;
  rules.weeklyBonuses = bonuses;
  return rules;
}
