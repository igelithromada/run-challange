import { Gauge, ListChecks, MapPin, Users } from "lucide-react";
import Metric from "./Metric";
import { RecordMetrics } from "./RecordCard";
import { ActivityTypeIcon } from "./ActivityTypeSelector";
import { isStrengthActivity } from "../lib/activity";
import { activityRateMetric, formatMetricNumber, type ActivityMetric } from "../lib/activityMetrics";
import { formatResultDuration } from "../lib/results";
import type { ActivityType } from "../types";

export default function ResultMetrics({ totals, type, summary = false, participants }: {
  totals: ActivityMetric; type: ActivityType; summary?: boolean; participants?: number;
}) {
  const strength = isStrengthActivity(type);
  return <RecordMetrics layout="summary">
    <Metric keepUnit icon={strength ? <ActivityTypeIcon type={type} size={summary ? 25 : 19}/> : <MapPin/>}
      label={strength ? summary ? "Celkem opakování" : "Opakování" : "Vzdálenost"}
      tone={strength ? "repetitions" : "distance"} value={strength ? formatMetricNumber(totals.repetitions, 0) : formatMetricNumber(totals.km)} unit={strength ? undefined : "km"}/>
    {!strength && <Metric keepUnit icon={<Gauge/>} tone="pace" {...activityRateMetric(type,totals.pace,"average")}/>}
    <Metric keepUnit label="Čas" tone="time" value={strength && totals.minutes === 0 ? "—" : formatResultDuration(totals.minutes).replace(/(\d) (h|min|s)(?=\s|$)/g, "$1\u00a0$2")}/>
    <Metric keepUnit icon={<ListChecks/>} label="Aktivity" tone="count" value={totals.count}/>
    {participants !== undefined && <Metric keepUnit icon={<Users/>} label="Účastníci" tone="count" value={participants}/>}
  </RecordMetrics>;
}

