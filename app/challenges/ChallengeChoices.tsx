"use client";

import { useId } from "react";
import { CalendarDays, ListChecks, Ruler, Target, type LucideIcon } from "lucide-react";
import FormField from "../components/FormField";
import { isStrengthActivity } from "../lib/activity";
import type { ActivityType, ChallengeKind } from "../types";
import styles from "./page.module.css";

type Choice<T extends string> = {
  value: T;
  label: string;
  description: string;
  Icon: LucideIcon;
};

export function ChallengeChoices<T extends string>({ label, choices, value, onChange, disabled, goals }: {
  label: string;
  choices: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  goals?: boolean;
}) {
  const id = useId();
  return <FormField label={label} group>
    <div className={goals ? `${styles.eventTypePicker} ${styles.goalChoices}` : styles.eventTypePicker}>
      {choices.map(({ value: option, label: title, description, Icon }) => {
        const name = `${id}-${option}`;
        return <button key={option} type="button" className="run-secondary-button" data-event-type={goals ? "goal" : option}
          aria-pressed={value === option} aria-labelledby={name} aria-describedby={`${name}-description`}
          disabled={disabled} onClick={() => onChange(option)}>
          <span className={styles.eventTypeLabel}><Icon size={18} aria-hidden="true"/><strong id={name}>{title}</strong></span>
          <span id={`${name}-description`} className={styles.eventTypeDescription}>{description}</span>
        </button>;
      })}
    </div>
  </FormField>;
}

export function ChallengeGoalChoices({ activityType, value, onChange, disabled, includeShared = false, teamCompetition = false }: {
  activityType: ActivityType;
  value: ChallengeKind;
  onChange: (value: ChallengeKind) => void;
  disabled?: boolean;
  includeShared?: boolean;
  teamCompetition?: boolean;
}) {
  const strength = isStrengthActivity(activityType);
  const choices: Choice<ChallengeKind>[] = [
    { value: "distance", label: strength ? "Počet opakování" : "Vzdálenost",
      description: strength ? "Sčítají se všechna opakování." : "Sčítají se všechny kilometry.", Icon: Ruler },
    { value: "activities", label: "Počet aktivit",
      description: "Počítá se každý záznam, i více za den.", Icon: ListChecks },
    { value: "activeDays", label: "Aktivní dny",
      description: teamCompetition ? "Každému členovi se den s aktivitou započte jednou. Dny členů se sčítají." : "Den s jednou nebo více aktivitami se počítá jednou.", Icon: CalendarDays },
  ];
  if (includeShared) choices.push({
    value: "sharedDistance", label: "Společný cíl",
    description: "Výkony všech účastníků se sčítají.", Icon: Target,
  });
  return <ChallengeChoices label="Typ cíle" choices={choices} value={value} onChange={onChange} disabled={disabled} goals />;
}
