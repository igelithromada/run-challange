"use client";
import UserAvatar from "./UserAvatar";
import { isStrengthActivity } from "../lib/activity";
import RecordCard, { RecordMetrics } from "./RecordCard";
import Metric from "./Metric";
import { ActivityTypeIcon } from "./ActivityTypeSelector";
import { MapPin, Gauge, ListChecks, Trophy } from "lucide-react";
import { formatCompactActivityTime, formatMetricNumber } from "../lib/activityMetrics";
import { formatResultDuration, type ResultPerson } from "../lib/results";
export default function ResultsPersonRow({
  person,
  type = "běh",
  alpha,
  mine,
  winner,
  onOpen,
}: {
  person: ResultPerson; type?:string;
  alpha: boolean;
  mine: boolean;
  winner: boolean;
  onOpen: () => void;
}) {
  const strength = isStrengthActivity(type);
  return (
    <RecordCard
      className={`results-person${winner ? ` is-winner rank-${person.rank}` : ""}${mine ? " is-mine" : ""}`}
    >
      <button
        type="button"
        className="results-person-open"
        onClick={onOpen}
        aria-label={`Profil ${person.name}`}
      >
        <span className="results-person-rank">
          {alpha ? null : <>{winner && <Trophy size={17}/>}<span>{person.rank}.</span></>}
        </span>
        <UserAvatar name={person.name} url={person.avatarUrl}/>
        <span className="results-person-name">
          <strong>
            {person.name}
            {mine ? " · ty" : ""}
          </strong>
        </span>
      </button>
      <RecordMetrics layout="summary">
        <Metric icon={strength ? <ActivityTypeIcon type={type} size={19}/> : <MapPin/>} label={strength ? "Opakování" : "Vzdálenost"} tone={strength ? "repetitions" : "distance"} value={strength ? formatMetricNumber(person.repetitions,0) : formatMetricNumber(person.km)} unit={strength ? undefined : "km"}/>
        {!strength && <Metric icon={<Gauge/>} label="Průměrné tempo" tone="pace" value={person.pace > 0 ? formatCompactActivityTime(person.pace) : "—"} unit={person.pace > 0 ? "/km" : undefined}/>}
        <Metric label="Čas" tone="time" value={strength && person.minutes === 0 ? "—" : formatResultDuration(person.minutes)}/>
        <Metric icon={<ListChecks/>} label="Aktivity" tone="count" value={person.count}/>
      </RecordMetrics>
    </RecordCard>
  );
}
