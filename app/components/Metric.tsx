import type { ReactNode } from "react";

import { ChevronRight, Clock3, Gauge, MapPin, Hash, Repeat2, Target, CheckCircle2, Award } from "lucide-react";

const standardIcons: Partial<Record<MetricTone, ReactNode>> = { distance: <MapPin/>, time: <Clock3/>, pace: <Gauge/>, count:<Hash/>, repetitions:<Repeat2/>, target:<Target/>, success:<CheckCircle2/>, award:<Award/> };

type MetricTone = "distance" | "time" | "pace" | "repetitions" | "count" | "target" | "success" | "award";

/** Shared measurement: icon and label above a value and optional supporting detail. */
export default function Metric({ icon, label, value, unit, detail, tone, keepUnit = false, className = "", title, href }: {
  icon?: ReactNode;
  label: string;
  value: ReactNode;
  unit?: string;
  keepUnit?: boolean;
  detail?: ReactNode;
  tone?: MetricTone;
  className?: string;
  title?: string;
  href?: string;
}) {
  const content = <>
    <div className="app-metric-heading"><span className="app-metric-icon" aria-hidden="true">{icon ?? (tone && standardIcons[tone])}</span><span>{label}</span>{href && <ChevronRight className="app-metric-link-arrow" size={15} aria-hidden="true"/>}</div>
    <strong className="app-metric-value">{value}{unit && <>{keepUnit?"\u00a0":" "}<small className="app-metric-unit">{unit}</small></>}</strong>
    {detail && <small className="app-metric-detail">{detail}</small>}
  </>;
  const classes = `app-metric ${className}`.trim();
  return href
    ? <a href={href} className={classes + " app-metric-link"} data-metric-tone={tone} title={title}>{content}</a>
    : <div className={classes} data-metric-tone={tone} title={title}>{content}</div>;
}

