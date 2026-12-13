"use client";

import { Activity, ChevronDown } from "lucide-react";
import FormField from "./FormField";
import { useState, type FormEvent } from "react";
import { auth } from "../lib/firebase";
import { MAX_DAILY_BONUS, parseRunningPointsConfig, RUN_POINT_FIELDS, type RunningPointsConfig } from "../lib/runningPointsConfig";
import { applyRunningPointsRules, refreshRunningPointsRules, useRunningPointsRules } from "../lib/useRunningPointsRules";
import { ACTIVITY_TYPES, activityLabel } from "../lib/activity";
import RunningPointsRules from "./RunningPointsRules";

function SettingsForm({ rules }: { rules: RunningPointsConfig }) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const user = auth.currentUser;
    if (!user || saving) return;
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(RUN_POINT_FIELDS.map(({ key }) => [key, Number(form.get(key))]));
    const weeklyBonuses = rules.weeklyBonuses.map((_, index) => index === 0 ? 0 : Number(form.get(`day-${index}`)));
    const edited = parseRunningPointsConfig({ ...values, weeklyBonuses, activeTypes: form.getAll('activeTypes') });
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
      setMessage("Bodování bylo uloženo.");
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : "Bodování se nepodařilo uložit.");
    } finally {
      setSaving(false);
    }
  }

  return <form className="professional-form admin-points-form" onSubmit={save}>
    <small>Změny přepočítají dosavadní body a úrovně.</small>
    <fieldset disabled={saving} className="admin-points-group">
      <legend>Dostupné aktivity</legend>
      <div className="admin-activity-options">{ACTIVITY_TYPES.map(type=><label key={type} className="settings-notification-row"><span>{activityLabel(type)}</span><input type="checkbox" role="switch" className="app-setting-switch" name="activeTypes" value={type} defaultChecked={rules.activeTypes.includes(type)}/></label>)}</div>
      <small>Vypnuté aktivity zůstávají v historii.</small>
    </fieldset>
    {([{title:"Body za vzdálenost",fields:RUN_POINT_FIELDS.slice(0,4)},{title:"Neaktivita",fields:RUN_POINT_FIELDS.slice(4,6)},{title:"Úrovně",fields:RUN_POINT_FIELDS.slice(6)}]).map(group=><fieldset key={group.title} disabled={saving} className="admin-points-group">
      <legend>{group.title}</legend>
      <div className="admin-point-fields">{group.fields.map(({key,label,min,max,step})=><FormField key={key} label={label} className="admin-point-field"><input type="number" name={key} required min={min} max={max} step={step} defaultValue={rules[key]}/></FormField>)}</div>
    </fieldset>)}
    <fieldset disabled={saving} className="admin-points-group">
      <legend>Bonus za pravidelnost</legend>
      <small>První den bez bonusu.</small>
      <div className="admin-point-days">{rules.weeklyBonuses.slice(1).map((bonus,index)=><FormField key={index} label={`${index+2}. den`}><input type="number" name={`day-${index+1}`} required min={0} max={MAX_DAILY_BONUS} step={1} defaultValue={bonus}/></FormField>)}</div>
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
