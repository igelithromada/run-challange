import { Gauge, ListChecks, MapPin, Users } from "lucide-react";
import Metric from "./Metric";
import { RecordMetrics } from "./RecordCard";
import { ActivityTypeIcon } from "./ActivityTypeSelector";
import { isStrengthActivity } from "../lib/activity";
import { formatCompactActivityTime, formatMetricNumber, type ActivityMetric } from "../lib/activityMetrics";
import { formatResultDuration } from "../lib/results";
import type { ActivityType } from "../types";

export default function ResultMetrics({ totals, type, summary = false, participants }: {
  totals: ActivityMetric; type: ActivityType; summary?: boolean; participants?: number;
}) {
  const strength = isStrengthActivity(type);
  return <RecordMetrics layout="summary">
    <Metric icon={strength ? <ActivityTypeIcon type={type} size={summary ? 25 : 19}/> : <MapPin/>}
      label={strength ? summary ? "Celkem opakování" : "Opakování" : "Vzdálenost"}
      tone={strength ? "repetitions" : "distance"} value={strength ? formatMetricNumber(totals.repetitions, 0) : formatMetricNumber(totals.km)} unit={strength ? undefined : "km"}/>
    {!strength && <Metric icon={<Gauge/>} label="Průměrné tempo" tone="pace" value={totals.pace > 0 ? formatCompactActivityTime(totals.pace) : "—"} unit={totals.pace > 0 ? "/km" : undefined}/>}
    <Metric label="Čas" tone="time" value={strength && totals.minutes === 0 ? "—" : formatResultDuration(totals.minutes)}/>
    <Metric icon={<ListChecks/>} label="Aktivity" tone="count" value={totals.count}/>
    {participants !== undefined && <Metric icon={<Users/>} label="Účastníci" tone="count" value={participants}/>}
  </RecordMetrics>;
}
