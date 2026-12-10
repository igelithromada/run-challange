"use client";
import UserAvatar from "./UserAvatar";
import RecordCard from "./RecordCard";
import ResultMetrics from "./ResultMetrics";
import { Trophy } from "lucide-react";
import type { ResultPerson } from "../lib/results";
import type { ActivityType } from "../types";
export default function ResultsPersonRow({
  person,
  type = "běh",
  alpha,
  mine,
  winner,
  onOpen,
}: {
  person: ResultPerson; type?:ActivityType;
  alpha: boolean;
  mine: boolean;
  winner: boolean;
  onOpen: () => void;
}) {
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
      <ResultMetrics totals={person} type={type}/>
    </RecordCard>
  );
}
