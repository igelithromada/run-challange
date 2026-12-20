import Metric from "./Metric";
import { RecordMetrics } from "./RecordCard";
import { formatActivityDuration, formatCompactActivityTime, formatMetricNumber, recordDisplayPace } from "../lib/activityMetrics";

/** The same distance, duration and pace row for live and completed GPS activities. */
export default function ActivityMeasurementMetrics({ distanceKm, seconds }: { distanceKm: number; seconds: number }) {
  const km = Number.isFinite(distanceKm) && distanceKm > 0 ? distanceKm : 0;
  const minutes = Number.isFinite(seconds) && seconds > 0 ? seconds / 60 : 0;
  const pace = km >= 0.005 ? recordDisplayPace({ km, minuty: minutes }) : null;

  return <RecordMetrics className="activity-measurement-metrics" ruled>
    <Metric tone="distance" label="Vzdálenost" value={formatMetricNumber(km)} unit="km"/>
    <Metric tone="time" label="Čas" value={formatActivityDuration(minutes)}/>
    <Metric tone="pace" label="Tempo" value={pace === null ? "—" : formatCompactActivityTime(pace)} unit={pace === null ? undefined : "/km"}/>
  </RecordMetrics>;
}
