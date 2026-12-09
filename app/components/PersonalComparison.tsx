"use client";
import { TrendingUp } from "lucide-react";
import { formatMetricNumber } from "../lib/activityMetrics";
import { activityUnit, isStrengthActivity } from "../lib/activity";
import type { ActivityType } from "../types";
import styles from "./Motivation.module.css";

export default function PersonalComparison({ totals, type, now }: { totals: Map<string, number>; type: ActivityType; now: Date }) {
  const key = (d: Date) => d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0");
  const current = totals.get(key(now)) ?? 0;
  const previous = totals.get(key(new Date(now.getFullYear(), now.getMonth()-1, 1))) ?? 0;
  const max = Math.max(current, previous, 1);
  const unit = activityUnit(type);
  const format = (n: number) => formatMetricNumber(n, isStrengthActivity(type) ? 0 : 2);
  const remaining = Math.max(0, Math.round((previous-current)*100)/100);
  return <section className={`tile ${styles.panel}`}>
    <div className="progress-section-title"><TrendingUp/><div><h2>Překonej sám sebe</h2><p>Tvůj pokrok oproti minulému měsíci.</p></div></div>
    <div className={styles.comparison}>
      <div className={styles.line}><span>Minulý měsíc</span><strong>{format(previous)} {unit}</strong></div>
      <progress className={styles.previous} max={max} value={previous} aria-label="Minulý měsíc"/>
      <div className={styles.line}><span>Tento měsíc</span><strong>{format(current)} {unit}</strong></div>
      <progress max={max} value={current} aria-label="Tento měsíc"/>
    </div>
    <p className={styles.note}>{previous === 0 ? (current === 0 ? "Začni první aktivitou a vytvoř si vlastní cíl." : "Skvělý začátek! Buduješ si základ pro další měsíc.") : current > previous ? "Překonal jsi minulý měsíc. Skvělá práce!" : remaining === 0 ? "Vyrovnal jsi minulý měsíc. Další aktivitou ho překonáš!" : `Do vyrovnání minulého měsíce zbývá ${format(remaining)} ${unit}.`}</p>
  </section>;
}
