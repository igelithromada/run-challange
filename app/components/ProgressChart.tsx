"use client";

import { useMemo, useState, type PointerEvent } from "react";
import { CalendarDays, ChartNoAxesCombined, ChevronLeft, ChevronRight } from "lucide-react";
import { activityUnit, isStrengthActivity } from "../lib/activity";
import { formatCompactActivityTime, formatMetricNumber, activityRateMetric, paceFromDistance } from "../lib/activityMetrics";
import { addDays, localDateKey, weekStart, WEEKDAYS } from "../lib/calendarDates";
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
    <Metric keepUnit tone={strength ? "repetitions" : "distance"} label={strength ? "Opakování" : "Vzdálenost"}
      icon={strength ? <ActivityTypeIcon type={activityType}/> : undefined}
      value={formatMetricNumber(totals.amount)} unit={activityUnit(activityType)}/>
    <Metric keepUnit tone="time" label="Čas" value={hasTime ? formatCompactActivityTime(totals.minutes) : "—"}/>
    <Metric keepUnit tone="count" icon={<CalendarDays/>} label="Aktivity" value={totals.count}/>
    {!strength && <Metric keepUnit tone="pace" {...activityRateMetric(activityType,hasTime?paceFromDistance(totals.amount,totals.minutes):null,"average")}/>}
  </RecordMetrics>;
}

export default function ProgressChart({
  runs, activityType, loading = false, error = false, referenceDate,
}: {
  runs: ChartRun[];
  activityType: ActivityType;
  loading?: boolean;
  error?: boolean;
  referenceDate?: string;
}) {
  const strength = isStrengthActivity(activityType);
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [today] = useState(() => referenceDate ? new Date(referenceDate + "T12:00:00") : new Date());
  const monday = weekStart(today);
  const week = localDateKey(addDays(monday, weekOffset * 7));
  const { days, totals } = useMemo(() => weeklyProgress(runs, new Date(week + "T00:00:00")), [runs, week]);
  const todayKey = localDateKey(today);
  const last = days.reduce((latest, day, index) => localDateKey(day.date) <= todayKey ? index : latest, 0);
  const lastActive = days.reduce((latest, day, index) => day.count > 0 ? index : latest, -1);
  const activeIndex = Math.min(last, selectedDay ?? (lastActive >= 0 ? lastActive : last));
  const active = days[activeIndex];
  const maxAmount = days.reduce((max, day) => Math.max(max, day.amount), 0);
  const tickSize = strength ? Math.ceil(maxAmount / 4) : Math.ceil(maxAmount * 2.5) / 10;
  const max = Math.max(tickSize * 4, strength ? 4 : 1);
  const x = (index: number) => 3 + index * 94 / 6;
  const y = (amount: number) => 93 - amount / max * 86;

  function changeWeek(delta: number) {
    setWeekOffset(offset => Math.min(0, offset + delta));
    setSelectedDay(null);
  }

  function select(index: number) {
    setSelectedDay(Math.max(0, Math.min(last, index)));
  }

  function selectPointer(event: PointerEvent<SVGSVGElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    select(Math.round((((event.clientX - left) / width) * 100 - 3) * 6 / 94));
  }

  return <section className="tile progress-chart-section" aria-labelledby="progress-chart-title"
    data-metric-tone={strength ? "repetitions" : "distance"}>
    <div className="progress-section-title">
      <ChartNoAxesCombined className="progress-week-icon" aria-hidden="true"/>
      <h2 id="progress-chart-title">{strength ? "Opakování po týdnech" : "Vzdálenost po týdnech"}</h2>
    </div>
    {error && runs.length > 0 && <p role="status">Spojení se nepodařilo obnovit. Zobrazuji poslední načtené aktivity.</p>}
    {loading && runs.length === 0 ? <p role="status">Načítám aktivity…</p>
      : error && runs.length === 0 ? <p role="status">Aktivity se nepodařilo načíst. Obnov stránku.</p>
      : <>
        <div className="trainer-month-nav progress-week-nav">
          <button type="button" className="ui-icon-button" aria-label="Předchozí týden" onClick={() => changeWeek(-1)}><ChevronLeft size={18}/></button>
          <strong aria-live="polite">{weekLabel(days[0].date, days[6].date)}</strong>
          <button type="button" className="ui-icon-button" aria-label="Další týden" disabled={weekOffset === 0} onClick={() => changeWeek(1)}><ChevronRight size={18}/></button>
        </div>
        <div className="progress-chart-layout">
          <div className="progress-chart-y" aria-hidden="true">
            {ticks.map(tick => <span key={tick}>{formatMetricNumber(max * tick)}</span>)}
          </div>
          <svg className="progress-distance-chart" viewBox="0 0 100 100" preserveAspectRatio="none"
            role="slider" tabIndex={0} aria-label="Vybraný den" aria-valuemin={1} aria-valuemax={last + 1}
            aria-valuenow={activeIndex + 1} aria-valuetext={`${dated(active.date)}, ${formatMetricNumber(active.amount)} ${activityUnit(activityType)}`}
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
            <line x1={x(activeIndex)} x2={x(activeIndex)} y1="5" y2="96"
              stroke="var(--metric-mark)" strokeOpacity=".5" strokeDasharray="3 3" vectorEffect="non-scaling-stroke"/>
            <polyline points={days.slice(0, last + 1).map((day, index) => `${x(index)},${y(day.amount)}`).join(" ")}
              fill="none" stroke="var(--metric-mark)" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
            {days.slice(0, last + 1).map((day, index) => <line key={localDateKey(day.date)}
              x1={x(index)} x2={x(index)} y1={y(day.amount)} y2={y(day.amount)}
              stroke="var(--metric-mark)" strokeWidth={index === activeIndex ? 12 : 6}
              strokeLinecap="round" vectorEffect="non-scaling-stroke"/>)}
          </svg>
          <div className="progress-chart-x" aria-hidden="true">
            {WEEKDAYS.map((day, index) => <span key={day} style={{ left: `${x(index)}%` }}>{day}</span>)}
          </div>
        </div>
        <section className="progress-week-readout" aria-labelledby="progress-week-label">
          <h3 id="progress-week-label">{dated(active.date)}</h3>
          <ProgressMetrics totals={active} activityType={activityType}/>
        </section>
        <details className="progress-period-totals">
          <summary>Celý týden</summary>
          <ProgressMetrics totals={totals} activityType={activityType}/>
        </details>
      </>}
  </section>;
}

