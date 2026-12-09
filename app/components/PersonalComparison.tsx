"use client";
import type { returnMotivation } from "../lib/returnMotivation";
import { useState } from "react";
import { weekStart, addDays, localDateKey } from "../lib/calendarDates";
import { parseActivityDate } from "../lib/runData";
import { activityAmount } from "../lib/activity";
import { TrendingUp, Activity, Clock3, CalendarDays } from "lucide-react";
import { formatMetricNumber } from "../lib/activityMetrics";
import { activityUnit, isStrengthActivity } from "../lib/activity";
import Metric from "./Metric";
import RecordCard, { RecordMetrics } from "./RecordCard";
import type { ActivityType, RunData } from "../types";
import styles from "./Motivation.module.css";

export default function PersonalComparison({ runs, type, now, motivation }: { runs: RunData[]; type: ActivityType; now: Date; motivation?: ReturnType<typeof returnMotivation> }) {
  const [period, setPeriod] = useState<"week" | "month">("month");
  const start = period === "week" ? weekStart(now) : new Date(now.getFullYear(), now.getMonth(), 1);
  const prior = period === "week" ? addDays(start, -7) : new Date(now.getFullYear(), now.getMonth()-1, 1);
  const first = localDateKey(start), earlier = localDateKey(prior);
  let current = 0, previous = 0, minutes = 0, count = 0;
  const days = new Set<string>();
  for (const run of runs) {
    const date = parseActivityDate(run.timestamp);
    if (!date || date > now) continue;
    const key = localDateKey(date);
    if (key >= first) { current += activityAmount(run); count++; days.add(key); minutes += Math.max(0, Number(run.minuty) || 0); }
    else if (key >= earlier) previous += activityAmount(run);
  }
  const oldLabel = period === "week" ? "Minulý týden" : "Minulý měsíc";
  const newLabel = period === "week" ? "Tento týden" : "Tento měsíc";
  const max = Math.max(current, previous, 1);
  const unit = activityUnit(type);
  const format = (n: number) => formatMetricNumber(n, isStrengthActivity(type) ? 0 : 2);
  const remaining = Math.max(0, Math.round((previous-current)*100)/100);
  return <RecordCard className={styles.pulse}>
    <div className="progress-section-title"><TrendingUp/><div><h2>Překonej sám sebe</h2><p>Porovnání s minulým obdobím.</p></div></div>
    <div className="teams-tabs" role="group" aria-label="Období"><button aria-pressed={period === "week"} onClick={() => setPeriod("week")}>Týden</button><button aria-pressed={period === "month"} onClick={() => setPeriod("month")}>Měsíc</button></div>
    <div className={styles.comparison}>
      <div className={styles.line}><span>{oldLabel}</span><strong>{format(previous)} {unit}</strong></div>
      <progress className={styles.previous} max={max} value={previous} aria-label={oldLabel}/>
      <div className={styles.line}><span>{newLabel}</span><strong>{format(current)} {unit}</strong></div>
      <progress max={max} value={current} aria-label={newLabel}/>
    </div>
    <RecordMetrics><Metric icon={<Activity/>} tone="count" label="Aktivity" value={count}/><Metric icon={<Clock3/>} tone="time" label="Čas" value={Math.floor(minutes/60) + " h " + Math.round(minutes%60) + " min"}/><Metric icon={<CalendarDays/>} tone="target" label="Aktivní dny" value={days.size}/></RecordMetrics>
    <p className={styles.pulseNote}>{previous === 0 ? (current === 0 ? "Začni první aktivitou a vytvoř si vlastní cíl." : "Skvělý začátek! Buduješ si základ pro další měsíc.") : current > previous ? "Překonal jsi minulé období. Skvělá práce!" : remaining === 0 ? "Vyrovnal jsi minulé období. Další aktivitou ho překonáš!" : `Do vyrovnání minulého období zbývá ${format(remaining)} ${unit}.`}</p>
    {motivation&&<p className={styles.note}><strong>{motivation.title}</strong><br/>{motivation.detail} {motivation.advice}</p>}
  </RecordCard>;
}
