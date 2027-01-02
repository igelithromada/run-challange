import { ACTIVITY_TYPES } from "./activity";
import type { ActivityType } from "../types";
export const RUN_POINT_FIELDS = [
  { key: "minimumKm", label: "Minimální vzdálenost (km)", hint: "Nejkratší jednotlivý záznam běhu nebo chůze, za který se přidělí body za vzdálenost.", min: 0.1, max: 100, step: 0.1 },
  { key: "perKm", label: "Základní body za kilometr", hint: "Základní sazba za běh před bonusem za délku. Chůze získá 75 % bodů za stejnou trasu (zaokrouhleno).", min: 1, max: 100, step: 1 },
  { key: "distanceBonusCapKm", label: "Limit růstu bonusu (km)", hint: "S délkou trasy roste počet bodů za kilometr až do tohoto limitu. Poté zůstává sazba stejná. Nula bonus vypne.", min: 0, max: 1000, step: 1 },
  { key: "distanceDivisor", label: "Dělitel bonusu za délku", hint: "Příplatek k základní sazbě se počítá jako délka trasy do limitu dělená tímto číslem. Nižší hodnota bonus zesílí.", min: 1, max: 1000, step: 1 },
  { key: "inactivityDays", label: "Interval neaktivity (dny)", hint: "Po kolika dnech bez bodované aktivity se odečtou body. Odečet se opakuje za každý další celý interval.", min: 1, max: 365, step: 1 },
  { key: "inactivityPercent", label: "Odečet za interval (%)", hint: "Procento z aktuálně zbývajících bodů, ne z celkového historického zisku. Nula odečty vypne.", min: 0, max: 100, step: 1 },
  { key: "levelFactor", label: "Koeficient úrovní", hint: "Vyšší hodnota znamená, že je ke každé další úrovni potřeba více bodů.", min: 1, max: 10_000, step: 1 },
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
