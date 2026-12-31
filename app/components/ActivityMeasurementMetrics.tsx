import Metric from "./Metric";
import { RecordMetrics } from "./RecordCard";
import { formatActivityDuration, activityRateMetric, formatMetricNumber, paceFromDistance } from "../lib/activityMetrics";

/** The same distance, duration and pace row for live and completed GPS activities. */
export default function ActivityMeasurementMetrics({ distanceKm, seconds, activityType = "běh" }: { distanceKm: number; seconds: number; activityType?: string }) {
  const km = Number.isFinite(distanceKm) && distanceKm > 0 ? distanceKm : 0;
  const minutes = Number.isFinite(seconds) && seconds > 0 ? seconds / 60 : 0;
  const pace = km >= 0.005 ? paceFromDistance(km,minutes) : null;

  return <RecordMetrics className="activity-measurement-metrics" ruled>
    <Metric tone="distance" label="Vzdálenost" value={formatMetricNumber(km)} unit="km"/>
    <Metric tone="time" label="Čas" value={formatActivityDuration(minutes)}/>
    <Metric tone="pace" {...activityRateMetric(activityType,pace)}/>
  </RecordMetrics>;
}
