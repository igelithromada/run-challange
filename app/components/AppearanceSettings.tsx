"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { HexColorPicker } from "react-colorful";
import { Check, ChevronRight, Clock3, CloudSun, Moon, Palette, Rabbit, Sparkles, Sun } from "lucide-react";
import {readWeatherEffects,saveWeatherEffects,readWeatherLayer,saveWeatherLayer,type WeatherLayer} from "./WeatherEffects";
import { customPreviewInk, type Appearance, type Theme } from "../lib/appearance";

type Props = {
  appearance: Appearance;
  disabled?: boolean;
  onSave: (appearance: Appearance) => Promise<boolean>;
  onPreview?: (color: string) => void;
  onPreviewEnd?: () => void;
};

const schemes = [
  { theme: "light", label: "Světlý", Icon: Sun },
  { theme: "dark", label: "Tmavý", Icon: Moon },
  { theme: "default", label: "Výchozí", Icon: Palette },
  { theme: "auto", label: "Podle času", Icon: Clock3 },
  { theme: "weather", label: "Podle počasí", Icon: CloudSun },
  { theme: "kids", label: "Dětský", Icon: Rabbit },
  { theme: "custom", label: "Vlastní barva", Icon: Palette },
] as const;

export default function AppearanceSettings({ appearance, disabled, onSave, onPreview, onPreviewEnd }: Props) {
  const [effects,setEffects]=useState(true);
  const [layer,setLayer]=useState<WeatherLayer>("background");
  useEffect(()=>{setEffects(readWeatherEffects());setLayer(readWeatherLayer());},[]);
  const [draft, setDraft] = useState<string | null>(null);
  const id = useId();
  const [automaticStatus, setAutomaticStatus] = useState("");
  const automatic = appearance.theme === "auto" || appearance.theme === "weather";

  useEffect(() => {
    if (!automatic) return;
    const root = document.documentElement;
    const sync = () => {
      if (root.dataset.appearance === appearance.theme) setAutomaticStatus(root.dataset.appearanceStatus || "");
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["data-appearance", "data-appearance-status"] });
    return () => observer.disconnect();
  }, [automatic, appearance.theme]);
  const validDraft = draft !== null && /^#[0-9a-f]{6}$/i.test(draft);
  const previewColor = validDraft ? draft : appearance.customColor;
  const editing = draft !== null;
  useEffect(() => {
    if (!editing) return;
    return () => onPreviewEnd?.();
  }, [editing, onPreviewEnd]);
  useEffect(() => {
    if (validDraft) onPreview?.(draft);
  }, [validDraft, draft, onPreview]);
  const canBlend = appearance.theme !== "light" && appearance.theme !== "dark";

  async function saveCustom() {
    if (draft && await onSave({ ...appearance, theme: "custom", customColor: draft })) setDraft(null);
  }

  function select(theme: Theme) {
    if (theme === "custom") { setDraft(current => current === null ? appearance.customColor : null); return; }
    setDraft(null);
    if (theme !== appearance.theme) void onSave({ ...appearance, theme });
  }

  return (
    <section className="tile appearance-settings" aria-labelledby={id}>
      <div className="settings-section-heading">
        <Sparkles size={21} aria-hidden="true" />
        <h2 id={id}>Vzhled</h2>
      </div>

      <div className="appearance-presets" role="group" aria-label="Barevné schéma">
        {schemes.map(({ theme, label, Icon }) => (
          <button key={theme} type="button" className="appearance-preset" data-preview={theme}
            aria-pressed={appearance.theme === theme} aria-expanded={theme === "custom" ? draft !== null : undefined}
            aria-controls={theme === "custom" ? id + "-color" : undefined} disabled={disabled} onClick={() => select(theme)}>
            <span className="appearance-preview" aria-hidden="true" style={theme === "custom" ? { background: previewColor, color: customPreviewInk(previewColor) } : undefined}><Icon size={19} /></span>
            <span>{label}</span>
            {appearance.theme === theme && <Check className="appearance-check" size={15} aria-hidden="true" />}
          </button>
        ))}
      </div>

      {automatic && <p className="appearance-automatic-status" role="status">{automaticStatus || "Zjišťuji aktuální podmínky…"}<br/>{appearance.theme==="auto"?"Barvy se mění během dne od svítání až po noc.":"Barvy odpovídají aktuálnímu počasí v Dolní Lhotě."}</p>}

        <div id={id + "-color"} hidden={draft === null} className="appearance-editor">
          {draft !== null && (
            <>
              <p className="appearance-automatic-status">Živý náhled · barva se uloží až po potvrzení.</p>
              <div className="appearance-editor-controls" inert={disabled}>
                <HexColorPicker color={previewColor} onChange={setDraft} aria-label="Výběr vlastní barvy" />
                <label>
                  <span>Kód barvy</span>
                  <input type="text" inputMode="text" autoComplete="off" spellCheck={false}
                    pattern="#[0-9a-fA-F]{6}" maxLength={7} value={draft.toUpperCase()}
                    onChange={event => setDraft(event.target.value)} />
                </label>
              </div>
              <div className="appearance-editor-actions">
                <button className="run-secondary-button" type="button" disabled={disabled} onClick={() => setDraft(null)}>Zrušit</button>
                <button className="run-primary-button" type="button" disabled={disabled || !validDraft}
                  onClick={() => void saveCustom()}>Použít barvu</button>
              </div>
            </>
          )}
        </div>

      <label className="appearance-background">
        <span>
          <strong>Barevný přechod</strong>
          <small>{canBlend ? "Zapnuto: pozadí postupně mění odstín shora dolů. Vypnuto: pozadí má všude stejnou barvu." : "Tento režim má jednobarevné pozadí."}</small>
        </span>
        <input type="checkbox" role="switch" aria-label="Barevný přechod" checked={canBlend && appearance.gradientEnabled}
          disabled={disabled || !canBlend || editing} onChange={event => void onSave({ ...appearance, gradientEnabled: event.target.checked })} />
      </label>
      {<label className="appearance-background"><span><strong>Animace počasí</strong><small>Jemné animace podle počasí v Dolní Lhotě, nezávisle na zvolených barvách.</small></span><input type="checkbox" role="switch" aria-label="Animace počasí" checked={effects} disabled={disabled} onChange={event=>{setEffects(event.target.checked);saveWeatherEffects(event.target.checked);}}/></label>}
      {effects&&<div className="appearance-weather-layer">
        <strong>Umístění animace</strong>
        <div className="settings-segmented" role="group" aria-label="Umístění animace">
          {([["background","Na pozadí"],["foreground","V popředí"]] as const).map(([value,label])=><button key={value} type="button" aria-pressed={layer===value} disabled={disabled} onClick={()=>{setLayer(value);saveWeatherLayer(value);}}>{label}</button>)}
        </div>
        <small>{layer==="foreground"?"Efekty se zobrazují i přes karty a text.":"Efekty se zobrazují za kartami a textem."}</small>
      </div>}
      <Link href="/settings/logo" className="appearance-logo-link">
        Návrhy loga <ChevronRight size={18} aria-hidden="true" />
      </Link>
    </section>
  );
}
