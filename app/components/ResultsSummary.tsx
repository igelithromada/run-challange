"use client";
import { useMemo } from "react";
import RecordCard from "./RecordCard";
import ResultMetrics from "./ResultMetrics";
import { activityMetrics } from "../lib/activityMetrics";
import type { ActivityType, RunData } from "../types";

export default function ResultsSummary({ runs, type, mine }: {
  runs: RunData[]; type: ActivityType; mine: boolean;
}) {
  const totals = useMemo(() => activityMetrics(runs), [runs]);
  const count = useMemo(() => mine ? undefined : new Set(runs.map(run => run.uid)).size, [runs, mine]);
  return <RecordCard className="results-overview" aria-label={mine ? "Souhrn mých výsledků" : "Souhrn všech výsledků"}>
    <ResultMetrics totals={totals} type={type} summary participants={count}/>
  </RecordCard>;
}
