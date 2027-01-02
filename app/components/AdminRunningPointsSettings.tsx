"use client";

import { Activity, ChevronDown } from "lucide-react";
import FormField from "./FormField";
import { useState, type FormEvent } from "react";
import { auth } from "../lib/firebase";
import { MAX_DAILY_BONUS, parseRunningPointsConfig, RUN_POINT_FIELDS, type RunningPointsConfig } from "../lib/runningPointsConfig";
import { applyRunningPointsRules, refreshRunningPointsRules, useRunningPointsRules } from "../lib/useRunningPointsRules";
import { ACTIVITY_TYPES, activityLabel } from "../lib/activity";
import { levelThreshold, performancePoints, repsPerPoint } from "../lib/activityPoints";
import { formatPoints } from "./ActivityPointSummary";
import RunningPointsRules from "./RunningPointsRules";

const number = new Intl.NumberFormat("cs-CZ");
const percent = new Intl.NumberFormat("cs-CZ", { style: "percent", maximumFractionDigits: 1 });
const elapsed = (days: number) => days === 1 ? "1 dni" : `${number.format(days)} dnech`;

export function readRunningPointsForm(form: FormData) {
  const numeric = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  };
  return parseRunningPointsConfig({
    ...Object.fromEntries(RUN_POINT_FIELDS.map(({ key }) => [key, numeric(key)])),
    weeklyBonuses: Array.from({ length: 7 }, (_, index) => index === 0 ? 0 : numeric(`day-${index}`)),
    activeTypes: form.getAll("activeTypes"),
  });
}

export function PointsExample({ group, rules }: { group: "distance" | "inactivity" | "levels"; rules: RunningPointsConfig }) {
  return <div className="admin-points-example">
    <strong>{group === "distance" ? "Příklady bodů za trasu" : group === "inactivity" ? "Příklad odečtu z 1 000 bodů" : "Počet bodů pro dosažení úrovně"}</strong>
    {group === "distance" ? <>
      {[5, 10].map(km => <p key={km}>{km} km: běh <b>{formatPoints(performancePoints("běh", km, rules))}</b>, chůze <b>{formatPoints(performancePoints("chůze", km, rules))}</b></p>)}
      <small>{rules.minimumKm <= 10 && rules.distanceBonusCapKm > 0
        ? `Při 10 km je příplatek za délku ${percent.format(Math.min(10, rules.distanceBonusCapKm) / rules.distanceDivisor)} k základní sazbě. `
        : ""}Bez bonusu za pravidelnost.</small>
    </> : group === "inactivity" ? <>
      <p>Po {elapsed(rules.inactivityDays)}: <b>{formatPoints(Math.round(1000 * (1 - rules.inactivityPercent / 100)))}</b></p>
      <p>Po {elapsed(2 * rules.inactivityDays)}: <b>{formatPoints(Math.round(1000 * (1 - rules.inactivityPercent / 100) ** 2))}</b></p>
    </> : <p>{[2, 3, 5].map(level => <span key={level}>Úroveň {level}: <b>{formatPoints(levelThreshold(level, rules))}</b></span>)}</p>}
  </div>;
}

function SettingsForm({ rules }: { rules: RunningPointsConfig }) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<RunningPointsConfig | null | undefined>(undefined);
  const previewRules = draft === undefined ? rules : draft;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const user = auth.currentUser;
    if (!user || saving) return;
    const edited = readRunningPointsForm(new FormData(event.currentTarget));
    if (!edited) {
      setFailed(true);
      setMessage("Zkontroluj hodnoty v nastavení.");
      return;
    }

    setSaving(true);
    setFailed(false);
    setMessage("");
    try {
      const response = await fetch("/api/running-points", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${await user.getIdToken()}`, "Content-Type": "application/json" },
        body: JSON.stringify(edited),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Bodování se nepodařilo uložit.");
      const saved = parseRunningPointsConfig(data.rules);
      if (!saved) throw new Error("Uložená pravidla se nepodařilo načíst.");
      if (auth.currentUser?.uid === user.uid) applyRunningPointsRules(saved);
      setDraft(saved);
      setMessage("Bodování bylo uloženo.");
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : "Bodování se nepodařilo uložit.");
    } finally {
      setSaving(false);
    }
  }

  return <form className="professional-form admin-points-form" onSubmit={save} onChange={event => setDraft(readRunningPointsForm(new FormData(event.currentTarget)))}>
    <small className="admin-points-warning">Uložením změn se přepočítají dosavadní body a úrovně všech sportovců. Příklady níže reagují na právě zadané hodnoty.</small>
    <fieldset disabled={saving} className="admin-points-group">
      <legend>Dostupné aktivity</legend>
      <div className="admin-activity-options">{ACTIVITY_TYPES.map(type=><label key={type} className="settings-notification-row"><span>{activityLabel(type)}</span><input type="checkbox" role="switch" className="app-setting-switch" name="activeTypes" value={type} defaultChecked={rules.activeTypes.includes(type)}/></label>)}</div>
      <small>Vypnuté aktivity nelze nově přidávat. Vypnutí nesmaže dřívější záznamy ani jejich nárok na body.</small>
      <small>Kliky a dřepy se bodují podle počtu opakování za celý den: 1 bod za {repsPerPoint("kliky")} kliků nebo {repsPerPoint("dřepy")} dřepů.</small>
    </fieldset>
    {([{id:"distance",title:"Body za vzdálenost",fields:RUN_POINT_FIELDS.slice(0,4)},{id:"inactivity",title:"Neaktivita",fields:RUN_POINT_FIELDS.slice(4,6)},{id:"levels",title:"Úrovně",fields:RUN_POINT_FIELDS.slice(6)}] as const).map(group=><fieldset key={group.id} disabled={saving} className="admin-points-group">
      <legend>{group.title}</legend>
      <div className="admin-point-fields">{group.fields.map(({key,label,hint,min,max,step})=><FormField key={key} label={label} hint={hint} className="admin-point-field"><input type="number" name={key} required min={min} max={max} step={step} defaultValue={rules[key]}/></FormField>)}</div>
      {previewRules ? <PointsExample group={group.id} rules={previewRules}/> : group.id === "distance" && <small>Zadej platné hodnoty pro zobrazení příkladů.</small>}
    </fieldset>)}
    <fieldset disabled={saving} className="admin-points-group">
      <legend>Bonus za pravidelnost</legend>
      <small>Bonus za pořadí aktivního dne v týdnu (pondělí až neděle). Dny nemusí následovat po sobě. Za den stačí v součtu alespoň {number.format((previewRules ?? rules).minimumKm)} km během nebo chůzí (vzdálenosti se sčítají), 10 kliků nebo 20 dřepů. Bonus se přičte jen jednou denně; první aktivní den je bez bonusu.</small>
      <div className="admin-point-days">{rules.weeklyBonuses.slice(1).map((bonus,index)=><FormField key={index} label={`${index+2}. den`} hint="bodů"><input type="number" name={`day-${index+1}`} required min={0} max={MAX_DAILY_BONUS} step={1} defaultValue={bonus}/></FormField>)}</div>
    </fieldset>
    <button type="submit" className="run-primary-button" disabled={saving}>{saving?"Ukládám…":"Uložit nastavení"}</button>
    {message && <p role={failed ? "alert" : "status"}>{message}</p>}
  </form>;
}

export default function AdminRunningPointsSettings() {
  const { rules, error } = useRunningPointsRules();
  return <details className="tile admin-panel admin-points admin-disclosure">
    <summary><Activity size={21}/><span>Aktivity a bodování</span><ChevronDown size={16}/></summary>
    {rules ? <>
      <SettingsForm rules={rules}/>
      <details className="admin-disclosure admin-scoring-preview"><summary>Náhled pravidel pro uživatele <ChevronDown size={16}/></summary><RunningPointsRules rules={rules} detailed/></details>
    </> : error ? <>
      <p role="alert">Nastavení bodování se nepodařilo načíst.</p>
      <button type="button" className="run-secondary-button" onClick={() => void refreshRunningPointsRules(true)}>Zkusit znovu</button>
    </> : <p role="status">Načítám nastavení bodování…</p>}
  </details>;
}
