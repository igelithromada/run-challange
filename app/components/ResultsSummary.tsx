"use client";
import { useMemo } from "react";
import RecordCard from "./RecordCard";
import ResultMetrics from "./ResultMetrics";
import { activityMetrics, type ActivityMetric } from "../lib/activityMetrics";
import type { ActivityType, RunData } from "../types";

export default function ResultsSummary({ runs, type, mine, totals:prepared, participants }: {
  runs: RunData[]; type: ActivityType; mine: boolean; totals?:ActivityMetric; participants?:number;
}) {
  const totals = useMemo(() => prepared ?? activityMetrics(runs), [runs,prepared]);
  const count = useMemo(() => mine ? undefined : participants ?? new Set(runs.map(run => run.uid)).size, [runs, mine, participants]);
  return <RecordCard className="results-overview" aria-label={mine ? "Souhrn mých výsledků" : "Souhrn všech výsledků"}>
    <ResultMetrics totals={totals} type={type} summary participants={count}/>
  </RecordCard>;
}
