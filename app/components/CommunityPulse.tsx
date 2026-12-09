"use client";
import { useMemo } from "react";
import { Activity, Users, MapPin, Dumbbell } from "lucide-react";
import { filteredRunsQuery } from "../lib/services/runs";
import { useSharedFirestoreQuery } from "../lib/useSharedFirestoreQuery";
import { useScoringDay } from "../lib/useScoringDay";
import { localDateKey, addDays } from "../lib/calendarDates";
import { parseActivityDate } from "../lib/runData";
import { activityAmount, isStrengthActivity, recordActivityType } from "../lib/activity";
import { formatMetricNumber } from "../lib/activityMetrics";
import Metric from "./Metric";
import RecordCard, { RecordMetrics } from "./RecordCard";
import type { RunData } from "../types";
import styles from "./Motivation.module.css";

export default function CommunityPulse({ enabled }: { enabled: boolean }) {
  const day = useScoringDay();
  const today = localDateKey(new Date());
  const yesterday = localDateKey(addDays(new Date(), -1));
  const source = useMemo(() => filteredRunsQuery(yesterday, today), [yesterday, today]);
  const state = useSharedFirestoreQuery<RunData>("community-pulse:" + today, source, enabled && !!day);
  
  const totals = (date: string) => {
    const people = new Set<string>();
    let km = 0, reps = 0;
    for (const run of state.data) {
      const time = parseActivityDate(run.timestamp), amount = activityAmount(run);
      if (!time || time.getTime() > Date.now() || localDateKey(time) !== date || !amount) continue;
      if (run.uid) people.add(run.uid);
      if (isStrengthActivity(recordActivityType(run))) reps += amount; else km += amount;
    }
    return { people: people.size, km, reps };
  };
  const current = totals(today), previous = totals(yesterday);
  const active = current.people > 0 || current.km > 0 || current.reps > 0;
  const heading = !enabled || state.loading || state.error || (state.fromCache && !active) ? "Dnešní pohyb Lhoty" : active ? "Dolní Lhota dnes je v pohybu" : "Dolní Lhota dnes není v pohybu";
  return <RecordCard className={`${styles.panel} ${styles.pulse}`} aria-labelledby="community-pulse-title">
    <div className="progress-section-title"><Activity/><div><h2 id="community-pulse-title">{heading}</h2></div></div>
    {state.error ? <p>Aktivitu komunity se nepodařilo načíst.</p> : <>
      <RecordMetrics>
        <Metric icon={<Users/>} tone="count" label="Sportovci" value={!enabled || state.loading ? "—" : current.people}/>
        <Metric icon={<MapPin/>} tone="distance" label="Vzdálenost" value={!enabled || state.loading ? "—" : formatMetricNumber(current.km,1)} unit="km"/>
        <Metric icon={<Dumbbell/>} tone="repetitions" label="Opakování" value={!enabled || state.loading ? "—" : formatMetricNumber(current.reps,0)}/>
      </RecordMetrics>
      <p className={styles.pulseNote}>{!enabled || state.loading ? "Načítám dnešní aktivity…" : state.fromCache ? "Údaje z posledního načtení." : !active ? "Buď dnes první, kdo přidá svou aktivitu." : current.people > previous.people ? "Dnes už je aktivních více lidí než včera. Přidáš se?" : "Komunita už je dnes v pohybu. Přidáš se?"}</p>
    </>}
  </RecordCard>;
}
