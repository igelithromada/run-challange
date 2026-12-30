"use client";

import MonthYearHeading from "./MonthYearChooser";
import {selectableMonth} from "../lib/monthSelection";
import { useMemo, useState } from "react";
import { CalendarDays, Check, ChevronLeft, ChevronRight } from "lucide-react";
import { activityAmount, activityUnit } from "../lib/activity";
import { parseActivityDate } from "../lib/runData";
import { calendarMonthWeeks, localDateKey as key, WEEKDAYS } from "../lib/calendarDates";
import { formatMetricNumber as formatAmount } from "../lib/activityMetrics";
import type { ChartRun } from "../lib/progressChart";

const formatDay = (date: Date) => date.toLocaleDateString("cs-CZ", {
  weekday: "long", day: "numeric", month: "long", year: "numeric",
});

export default function ActivityCalendar({ runs, activityType = "běh" }: { runs: ChartRun[]; activityType?: string }) {
  const unit = activityUnit(activityType);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState(() => key(new Date()));
  const today = new Date();
  const todayKey = key(today);
  const month = new Date(today.getFullYear(), today.getMonth() + offset, 1, 12);
  const monthLabel = month.toLocaleDateString("cs-CZ", { month: "long", year: "numeric" });
  const weeks = calendarMonthWeeks(month);
  const totals = useMemo(() => {
    const result = new Map<string, { amount: number; count: number }>();
    for (const run of runs) {
      const date = parseActivityDate(run.timestamp);
      const amount = activityAmount(run);
      if (!date || date > new Date() || amount <= 0) continue;
      const dateKey = key(date);
      const previous = result.get(dateKey);
      result.set(dateKey, { amount: (previous?.amount ?? 0) + amount, count: (previous?.count ?? 0) + 1 });
    }
    return result;
  }, [runs]);
  const value = totals.get(selected);
  const prefix = key(month).slice(0, 7);
  const monthDays = [...totals].filter(([date]) => date.startsWith(prefix));
  const total = monthDays.reduce((sum, [, day]) => sum + day.amount, 0);

  function selectMonth(delta: number) {
    selectCalendarMonth(new Date(month.getFullYear(), month.getMonth()+delta, 1, 12));
  }
  function selectCalendarMonth(next:Date) {
    if(!selectableMonth(next.getFullYear(),next.getMonth(),undefined,todayKey))return;
    const nextOffset = (next.getFullYear()-today.getFullYear())*12+next.getMonth()-today.getMonth();
    setOffset(nextOffset);
    const firstActive = [...totals.keys()].filter(date => date.startsWith(key(next).slice(0, 7))).sort()[0];
    setSelected(nextOffset === 0 ? todayKey : firstActive ?? key(next));
  }

  return <section className="tile trainer-plan-card activity-calendar-card" aria-labelledby="activity-calendar-title">
    <div className="progress-section-title">
      <CalendarDays className="training-plan-icon" aria-hidden="true"/><div><h2 id="activity-calendar-title">Kalendář aktivit</h2></div>
    </div>
    <div className="trainer-month-nav activity-month-nav">
      <button type="button" className="ui-icon-button" aria-label="Předchozí měsíc" disabled={!selectableMonth(month.getFullYear(),month.getMonth()-1)} onClick={() => selectMonth(-1)}><ChevronLeft size={18}/></button>
      <MonthYearHeading month={month} max={todayKey} onSelect={selectCalendarMonth}/>
      <button type="button" className="ui-icon-button" aria-label="Další měsíc" disabled={offset === 0} onClick={() => selectMonth(1)}><ChevronRight size={18}/></button>
    </div>
    <div className="trainer-calendar-weekdays" aria-hidden="true">
      {WEEKDAYS.map(day => <span key={day}>{day}</span>)}
    </div>
    <div className="trainer-calendar activity-month-calendar" role="group" aria-label={`Aktivity za ${monthLabel}`}>
      {weeks.map((week, index) => <div className="trainer-calendar-week" key={index}>
        {week.map(date => {
          const dateKey = key(date);
          const outside = date.getMonth() !== month.getMonth();
          const activity = outside ? undefined : totals.get(dateKey);
          const isSelected = !outside && dateKey === selected;
          return <button key={dateKey} type="button" disabled={outside || dateKey > todayKey}
            className={`trainer-calendar-day${outside ? " outside" : ""}${dateKey < todayKey ? " past" : ""}${activity ? " selected done" : isSelected ? " selected" : ""}`}
            aria-current={!outside && dateKey === todayKey ? "date" : undefined}
            aria-pressed={outside ? undefined : isSelected}
            aria-label={`${formatDay(date)}, ${formatAmount(activity?.amount ?? 0)} ${unit}`}
            onClick={() => setSelected(dateKey)}>
            <span>{date.getDate()}</span>
            {activity && <><small>{formatAmount(activity.amount)} {unit === "km" ? unit : "×"}</small><Check size={13} aria-hidden="true"/></>}
          </button>;
        })}
      </div>)}
    </div>
    <output className="activity-calendar-detail">
      <strong>{formatDay(new Date(selected + "T12:00:00"))}</strong>
      <span>{formatAmount(value?.amount ?? 0)} {unit} · {value?.count ?? 0} {(value?.count ?? 0)===1?"aktivita":(value?.count ?? 0)>=2&&(value?.count ?? 0)<=4?"aktivity":"aktivit"}</span>
    </output>
    <p className="chart-hint">Za měsíc: {monthDays.length} {monthDays.length===1?"aktivní den":monthDays.length>=2&&monthDays.length<=4?"aktivní dny":"aktivních dní"} · {formatAmount(total)} {unit}</p>
  </section>;
}
