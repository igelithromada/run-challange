"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { auth } from "../lib/firebase";
import { ACTIVITY_TYPES, activityLabel, isStrengthActivity } from "../lib/activity";
import { formatMetricNumber } from "../lib/activityMetrics";
import { challengeUnit } from "../lib/challengeMeasurement";
import { formatResultDuration } from "../lib/results";
import RecordCard, { RecordMetrics } from "./RecordCard";
import Metric from "./Metric";
import { ActivityTypeIcon } from "./ActivityTypeSelector";
import PeopleList from "./PeopleList";
import type { ChallengeData, PublicProfileData } from "../types";
import type { Period, TeamSummary } from "../lib/teams/standings";

type TeamChallengeResult = Pick<ChallengeData, "id" | "name" | "kind" | "state"> & {
  rank: number;
  result: number;
  teamCount: number;
};
type Entry = TeamSummary & { id: string; name: string; challenges: TeamChallengeResult[] };

const periods = [["week", "Týden"], ["month", "Měsíc"], ["all", "Celkem"]] as const;
const rankingOptions = [["km", "Běh a chůze"], ["squats", "Dřepy"], ["pushups", "Kliky"]] as const;
type RankingMetric = typeof rankingOptions[number][0];

export default function TeamPerformance({ id, uid, members, managerId }: {
  id: string;
  uid: string;
  members?: PublicProfileData[];
  managerId?: string;
}) {
  const [period, setPeriod] = useState<Period>("month");
  const [rankingMetric, setRankingMetric] = useState<RankingMetric>("km");
  const [data, setData] = useState<Entry | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const user = auth.currentUser;
    if (!uid || user?.uid !== uid) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setError(false);
    void user.getIdToken().then(token => fetch("/api/teams/statistics?" + new URLSearchParams({ period, id }), {
      headers: { Authorization: "Bearer " + token }, signal, cache: "no-store",
    })).then(async response => {
      if (!response.ok) throw new Error("Týmové výsledky se nepodařilo načíst.");
      return response.json();
    }).then(result => {
      if (!signal.aborted && auth.currentUser?.uid === uid) setData(result.data);
    }).catch(() => {
      if (!signal.aborted) setError(true);
    }).finally(() => {
      if (!signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [id, uid, period, retry]);

  const stats = !loading && !error ? data : null;
  const amounts = new Map(stats?.memberAmounts.map(member => [member.userId, member[rankingMetric]]));
  const memberAmount = (id: string) => amounts.get(id) ?? 0;
  const ordered = [...(members || [])].sort((a, b) => memberAmount(b.id) - memberAmount(a.id) ||
    (a.nickname || "").localeCompare(b.nickname || "", "cs") || a.id.localeCompare(b.id));
  const unit = rankingMetric === "km" ? "km" : "opak.";
  let rank = 0;
  const results = stats ? Object.fromEntries(ordered.map((member, index) => {
    const amount = memberAmount(member.id);
    if (index === 0 || amount !== memberAmount(ordered[index - 1].id)) rank = index + 1;
    return [member.id, { rank, label: `${formatMetricNumber(amount)} ${unit}` }];
  })) : undefined;
  const challenges = stats?.challenges || [];

  return <>
    <RecordCard className="team-performance">
      <h2 className="team-performance-heading">Společně v pohybu</h2>
      <div className="results-main-tabs" role="group" aria-label="Období">
        {periods.map(([value, label]) => (
          <button type="button" key={value} aria-pressed={period === value} onClick={() => setPeriod(value)}>{label}</button>
        ))}
      </div>
      {loading && <p role="status">Načítám společné výkony…</p>}
      {error && <p role="alert">Výsledky nejsou dostupné. <button onClick={() => setRetry(value => value + 1)}>Zkusit znovu</button></p>}
      {!loading && !error && !stats && <p>Tým nebyl nalezen.</p>}
      {stats && <>
        <RecordMetrics layout="summary">
          {ACTIVITY_TYPES.map(type => (
            <Metric key={type} icon={<ActivityTypeIcon type={type}/>} label={activityLabel(type)}
              tone={isStrengthActivity(type) ? "repetitions" : "distance"} value={formatMetricNumber(stats.sports[type].amount)}
              unit={isStrengthActivity(type) ? "opakování" : "km"}/>
          ))}
        </RecordMetrics>
        <RecordMetrics layout="summary">
          <Metric label="Aktivity" tone="count" value={stats.count}/>
          <Metric label="Celkový čas" tone="time" value={formatResultDuration(stats.minutes)}/>
        </RecordMetrics>
        <div className="team-participation">
          <div className="team-performance-row"><span>Aktivní členové</span><strong>{stats.active} z {stats.memberCount}</strong></div>
          <progress className="team-participation-progress" aria-label="Zapojení současných členů"
            value={stats.active} max={Math.max(1, stats.memberCount)}/>
        </div>
        {stats.undated > 0 && <p className="chart-hint">Příspěvky bez dohledatelného data jsou pouze v celkovém souhrnu. Čas některých starších záznamů nemusí být dostupný.</p>}
        <div>
          <div className="team-performance-row"><h3>Týmové výzvy</h3><strong>{challenges.length}</strong></div>
          {challenges.length === 0 ? <p>V tomto období tým nemá žádnou výzvu.</p> :
            <ul className="team-members-list">
              {challenges.map(challenge => (
                <li key={challenge.id}>
                  <Link href={`/challenges/${encodeURIComponent(challenge.id)}`} className="team-performance-row" prefetch={false}>
                    <span>{challenge.name}</span>
                    <strong>{challenge.state === "planned" ? "Přihlášen" :
                      `${challenge.rank}. z ${challenge.teamCount} · ${formatMetricNumber(challenge.result)} ${challengeUnit(challenge.kind)}`}</strong>
                  </Link>
                </li>
              ))}
            </ul>}
        </div>
      </>}
    </RecordCard>
    {members && <PeopleList id="clenove" title={stats ? "Pořadí členů" : "Členové"} people={ordered} managerId={managerId}
      results={results} empty="Tým nemá žádné členy." controls={stats && (
        <div className="results-main-tabs" role="group" aria-label="Měřítko pořadí členů">
          {rankingOptions.map(([metric, label]) => (
            <button key={metric} type="button" aria-pressed={metric === rankingMetric} onClick={() => setRankingMetric(metric)}>{label}</button>
          ))}
        </div>
      )}/>}
  </>;
}
