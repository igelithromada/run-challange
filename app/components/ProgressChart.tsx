"use client";

import { useMemo, useState, type PointerEvent } from "react";
import { CalendarDays, ChartColumn } from "lucide-react";
import { activityUnit, isStrengthActivity } from "../lib/activity";
import { formatCompactActivityTime, formatMetricNumber } from "../lib/activityMetrics";
import { localDateKey } from "../lib/calendarDates";
import { weeklyProgress, type ChartRun, type ProgressTotals } from "../lib/progressChart";
import { ActivityTypeIcon, type ActivityType } from "./ActivityTypeSelector";
import Metric from "./Metric";
import { RecordMetrics } from "./RecordCard";

const ticks = [1, .75, .5, .25, 0];
const shortDate = (date: Date) => date.toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric" });
const dated = (date: Date) => date.toLocaleDateString("cs-CZ");
const weekLabel = (from: Date, to: Date) => localDateKey(from) === localDateKey(to)
  ? dated(from)
  : `${from.getFullYear() === to.getFullYear() ? shortDate(from) : dated(from)} – ${dated(to)}`;

function ProgressMetrics({ totals, activityType }: { totals: ProgressTotals; activityType: ActivityType }) {
  const strength = isStrengthActivity(activityType);
  const hasTime = totals.count > 0 && totals.completeTime;
  return <RecordMetrics layout="summary">
    <Metric tone={strength ? "repetitions" : "distance"} label={strength ? "Opakování" : "Vzdálenost"}
      icon={strength ? <ActivityTypeIcon type={activityType}/> : undefined}
      value={formatMetricNumber(totals.amount)} unit={activityUnit(activityType)}/>
    <Metric tone="time" label="Čas" value={hasTime ? formatCompactActivityTime(totals.minutes) : "—"}/>
    <Metric tone="count" icon={<CalendarDays/>} label="Aktivity" value={totals.count}/>
    {!strength && <Metric tone="pace" label="Průměrné tempo" value={hasTime ? formatCompactActivityTime(totals.minutes / totals.amount) : "—"} unit={hasTime ? "/km" : undefined}/>}
  </RecordMetrics>;
}

export default function ProgressChart({
  runs, activityType, loading = false, error = false,
}: {
  runs: ChartRun[];
  activityType: ActivityType;
  loading?: boolean;
  error?: boolean;
}) {
  const strength = isStrengthActivity(activityType);
  const [from, setFrom] = useState(() => {
    const today = new Date();
    return localDateKey(new Date(today.getFullYear(), today.getMonth(), 1));
  });
  const [to, setTo] = useState(() => localDateKey(new Date()));
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const { weeks, totals } = useMemo(() => weeklyProgress(runs, from, to), [runs, from, to]);
  const last = weeks.length - 1;
  const selection = weeks.findIndex(week => week.key === selectedKey);
  const activeIndex = selection < 0 ? weeks.reduce((latest, week, index) => week.count > 0 ? index : latest, -1) : selection;
  const active = weeks[activeIndex];
  const maxAmount = weeks.reduce((max, week) => Math.max(max, week.amount), 0);
  const tickSize = strength ? Math.ceil(maxAmount / 4) : Math.ceil(maxAmount * 2.5) / 10;
  const max = Math.max(tickSize * 4, .4);
  const y = (amount: number) => 94 - amount / max * 88;
  const slot = 100 / Math.max(1, weeks.length);
  const barWidth = Math.min(16, slot * .68);
  const labelIndices = last < 4 ? weeks.map((_, index) => index) : [0, Math.floor(last / 2), last];

  function select(index: number) {
    if (weeks[index]) setSelectedKey(weeks[index].key);
  }

  function selectPointer(event: PointerEvent<SVGSVGElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const index = Math.floor((event.clientX - left) / width * weeks.length);
    select(Math.max(0, Math.min(last, index)));
  }

  return <section className="tile progress-chart-section" aria-labelledby="progress-chart-title"
    data-metric-tone={strength ? "repetitions" : "distance"}>
    <div className="progress-section-title">
      <ChartColumn className="progress-week-icon" aria-hidden="true"/>
      <h2 id="progress-chart-title">{strength ? "Opakování po týdnech" : "Vzdálenost po týdnech"}</h2>
    </div>
    <div className="progress-chart-period">
      <label>Od data
        <input type="date" value={from} max={to || undefined} onChange={event => { setFrom(event.target.value); setSelectedKey(null); }}/>
      </label>
      <label>Do data
        <input type="date" value={to} min={from || undefined} onChange={event => { setTo(event.target.value); setSelectedKey(null); }}/>
      </label>
    </div>
    {error && runs.length > 0 && <p role="status">Spojení se nepodařilo obnovit. Zobrazuji poslední načtené aktivity.</p>}
    {!from || !to ? <p role="status">Vyber datum od a do.</p>
      : from > to ? <p role="status">Datum od nesmí být později než datum do.</p>
      : loading && runs.length === 0 ? <p role="status">Načítám aktivity…</p>
      : error && runs.length === 0 ? <p role="status">Aktivity se nepodařilo načíst. Obnov stránku.</p>
      : !active ? <p role="status">V tomto období zatím nemáš žádnou aktivitu.</p>
      : <>
        <div className="progress-chart-layout">
          <div className="progress-chart-y" aria-hidden="true">
            {ticks.map(tick => <span key={tick}>{formatMetricNumber(max * tick)}</span>)}
          </div>
          <svg className="progress-distance-chart" viewBox="0 0 100 100" preserveAspectRatio="none"
            role="slider" tabIndex={0} aria-label="Vybraný týden" aria-valuemin={1} aria-valuemax={weeks.length}
            aria-valuenow={activeIndex + 1} aria-valuetext={`${weekLabel(active.from, active.to)}, ${formatMetricNumber(active.amount)} ${activityUnit(activityType)}`}
            onKeyDown={event => {
              const movement: Record<string, number> = { ArrowRight: activeIndex + 1, ArrowUp: activeIndex + 1, ArrowLeft: activeIndex - 1, ArrowDown: activeIndex - 1, Home: 0, End: last };
              const index = movement[event.key];
              if (index === undefined) return;
              event.preventDefault();
              select(Math.max(0, Math.min(last, index)));
            }}
            onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); selectPointer(event); }}
            onPointerMove={event => {
              if (event.pointerType === "mouse" || event.currentTarget.hasPointerCapture(event.pointerId)) selectPointer(event);
            }}>
            {ticks.map(tick => <line key={tick} x1="0" x2="100" y1={y(max * tick)} y2={y(max * tick)}
              stroke="var(--hierarchy-line)" strokeWidth="1" vectorEffect="non-scaling-stroke"/>)}
            <rect x={activeIndex * slot} y="6" width={slot} height="88" fill="var(--metric-mark)" opacity=".12"/>
            {weeks.map((week, index) => {
              const height = week.amount > 0 ? Math.max(1.5, 94 - y(week.amount)) : 0;
              return <rect key={week.key} x={index * slot + (slot - barWidth) / 2} y={94 - height}
                width={barWidth} height={height || 1.2} rx={Math.min(1, barWidth / 2)}
                fill={height ? "var(--metric-mark)" : "var(--hierarchy-line)"} opacity={index === activeIndex ? 1 : .64}/>;
            })}
          </svg>
          <div className="progress-chart-x" aria-hidden="true">
            {labelIndices.map(index => <span key={weeks[index].key} style={{ left: `clamp(1rem, ${(index + .5) * slot}%, calc(100% - 1rem))` }}>{shortDate(weeks[index].from)}</span>)}
          </div>
        </div>
        <section className="progress-week-readout" aria-labelledby="progress-week-label">
          <h3 id="progress-week-label">{weekLabel(active.from, active.to)}</h3>
          <ProgressMetrics totals={active} activityType={activityType}/>
        </section>
        <details className="progress-period-totals">
          <summary>Celé období</summary>
          <ProgressMetrics totals={totals} activityType={activityType}/>
        </details>
      </>}
  </section>;
}
