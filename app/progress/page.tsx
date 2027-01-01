"use client";
import ActivityPointSummary from "../components/ActivityPointSummary";
import { returnMotivation } from "../lib/returnMotivation";
import PersonalComparison from "../components/PersonalComparison";
import { useRunningPointsRules } from "../lib/useRunningPointsRules";
import { activityPoints } from "../lib/activityPoints";
import { localDateKey as dateKey } from "../lib/calendarDates";
import Metric from "../components/Metric";
import { RecordMetrics } from "../components/RecordCard";
import RunningPointsRules from "../components/RunningPointsRules";
import { useScoringDay } from "../lib/useScoringDay";
import { activityRateMetric, recordDisplayPace, formatMetricNumber } from "../lib/activityMetrics";
import { activityAmount, activityUnit, isStrengthActivity, recordActivityType } from "../lib/activity";

import { useEffect, useMemo, useState } from "react";
import { useSharedFirestoreQuery } from "../lib/useSharedFirestoreQuery";
import { onAuthStateChanged } from "firebase/auth";
import { useRouter } from "next/navigation";
import { CalendarDays, MapPin, Trophy, Flame, Shield } from "lucide-react";
import { auth } from "../lib/firebase";
import { parseActivityDate } from "../lib/runData";
import ActivityCalendar from "../components/ActivityCalendar";
import ProgressChart from "../components/ProgressChart";
import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";
import LoadingSkeleton from "../components/LoadingSkeleton";
import ActivityTypeSelector, { ActivityType, ActivityTypeIcon } from "../components/ActivityTypeSelector";
import type { RunData } from "../types";
import { personalHistoryQuery } from "../lib/services/runs";


export default function ProgressPage() {
  const router = useRouter();
  const [menuVisible, setMenuVisible] = useState(false);
  const [registeredAt,setRegisteredAt]=useState<string|undefined>();
  const [uid, setUid] = useState("");
  const [goalType, setGoalType] = useState<ActivityType>("běh");
 useEffect(() => {
   try {
     const cached = localStorage.getItem("dolni-lhota-default-activity-v1");
     if (cached === "běh" || cached === "chůze" || cached === "dřepy" || cached === "kliky") setGoalType(cached);
   } catch {}
 }, []);
  useEffect(() => onAuthStateChanged(auth, user => {
    if (!user) { router.push("/login"); return; }
    setUid(user.uid);
    setRegisteredAt(user.metadata.creationTime);
  }), [router]);

  const personalQuery = useMemo(() => personalHistoryQuery(uid || "__no_user__"), [uid]);
  const personalState = useSharedFirestoreQuery<RunData>("personal-history:v2:" + (uid || "none"), personalQuery, !!uid);
  const now = new Date();
  const strength = isStrengthActivity(goalType), unit = activityUnit(goalType);
  const eligible = personalState.data.flatMap(run => {
    if (recordActivityType(run) !== goalType) return [];
    const date = parseActivityDate(run.timestamp);
    const amount = activityAmount(run);
    return date && date <= now && amount > 0 ? [{ run, date, amount }] : [];
  });
  const selected = eligible.map(entry => entry.run);
  const sorted = eligible.sort((a, b) => +a.date - +b.date);
  type Entry = (typeof sorted)[number];
  const longest = sorted.reduce<Entry | null>((best, entry) => !best || entry.amount > best.amount ? entry : best, null);
  const fastestPace = sorted.reduce<number | null>((best, {run}) => {
    const pace = recordDisplayPace(run,goalType);
    return pace !== null && (best === null || pace < best) ? pace : best;
  }, null);
  const activeDays = new Set<string>();
  const monthlyTotals = new Map<string, number>();
  for (const { date, amount } of sorted) {
    const day = dateKey(date), month = day.slice(0, 7);
    activeDays.add(day);
    monthlyTotals.set(month, (monthlyTotals.get(month) ?? 0) + amount);
  }
  const bestMonth = Math.max(0, ...monthlyTotals.values());
  const streak = (() => {
    let count=0; const cursor=new Date(now.getFullYear(),now.getMonth(),now.getDate());
    if (!activeDays.has(dateKey(cursor))) cursor.setDate(cursor.getDate()-1);
    while (activeDays.has(dateKey(cursor))) { count++; cursor.setDate(cursor.getDate()-1); }
    return count;
  })();

  const scoringDay = useScoringDay();
  const { rules, error: rulesError } = useRunningPointsRules();
  const score = useMemo(() => rules ? activityPoints(personalState.data, scoringDay ? undefined : 0, rules) : undefined, [personalState.data, scoringDay, rules]);

  return <>
    <Navbar title="Můj pokrok" onMenuClick={()=>setMenuVisible(true)} onHomeClick={()=>router.push("/app")}/>
    <Sidebar visible={menuVisible} onClose={()=>setMenuVisible(false)}/>
    <main className="container progress-page">
      <ActivityTypeSelector value={goalType} onChange={setGoalType} ariaLabel="Typ aktivity pro pokrok" />
      {(!personalState.loading || personalState.data.length > 0) && (!personalState.error || personalState.data.length > 0) &&
        <section className="tile progress-point-summary" aria-labelledby="progress-points-title">
          <div className="progress-section-title"><Shield aria-hidden="true"/><div><h2 id="progress-points-title">Body a úroveň</h2></div></div>
          {score ? <>
            <ActivityPointSummary score={score} collapsible details={<RunningPointsRules rules={score.rules}/>}/>
          </> : <p role="status">{rulesError ? "Pravidla bodování se nepodařilo načíst." : "Načítám pravidla bodování…"}</p>}
        </section>}
      {(!personalState.loading || personalState.data.length > 0) && (!personalState.error || personalState.data.length > 0) && <>
      <PersonalComparison runs={selected} type={goalType} now={now} motivation={rules&&!personalState.loading&&!personalState.error&&!personalState.fromCache?returnMotivation(personalState.data,registeredAt,now,rules.activeTypes):null}/>
      <ActivityCalendar key={`calendar-${goalType}`} runs={selected} activityType={goalType} />

      <ProgressChart key={`chart-${goalType}`} runs={selected} activityType={goalType} loading={personalState.loading} error={!!personalState.error} />
      <section className="tile progress-records">
        <div className="progress-section-title"><Trophy/><div><h2>Osobní rekordy</h2><p>Nejlepší vlastní výkony.</p></div></div>
        <RecordMetrics layout="summary">
          <Metric keepUnit icon={strength ? <ActivityTypeIcon type={goalType}/> : <MapPin/>} tone={strength ? "repetitions" : "distance"}
            label={strength ? "Nejvíce v jedné aktivitě" : "Nejdelší aktivita"}
            value={longest ? formatMetricNumber(longest.amount) : "—"} unit={longest ? unit : undefined}/>
          {!strength && <Metric keepUnit tone="pace" {...activityRateMetric(goalType,fastestPace,"best")}/>}
          <Metric keepUnit icon={<CalendarDays/>} tone="count" label="Nejvíce za měsíc" value={formatMetricNumber(bestMonth)} unit={unit}/>
          <Metric keepUnit icon={<Flame/>} tone="award" label="Aktuální série" value={streak} unit={streak === 1 ? "den" : streak >= 2 && streak <= 4 ? "dny" : "dní"}/>
        </RecordMetrics>
      </section>
      </>}
      {personalState.loading && <LoadingSkeleton count={2} />}
      {personalState.error && !personalState.data.length && <ProgressChart key={`chart-${goalType}`} runs={selected} activityType={goalType} loading={personalState.loading} error={!!personalState.error} />}
    </main>
  </>;
}

