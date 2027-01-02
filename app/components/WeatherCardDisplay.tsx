import Metric from "./Metric";
import OverlayDialog from "./OverlayDialog";
import { Wind, Droplets, RefreshCw, MapPin, Info } from "lucide-react";
import type { WeatherResponse } from "../lib/weather";
import { precipitationContext, formatPrecipitation, nextForecastHours, forecastTemperaturePoints, weatherIsNight, weatherTime } from "../lib/weather";
import WeatherVisual, { weatherDescription } from "./WeatherVisual";

export const WEATHER_REFRESH_MS = 15 * 60 * 1000;
const temperatureLabel = (value?: number) => typeof value === "number" && Number.isFinite(value) ? `${Math.round(value)}°` : "—";
const probabilityValue = (value?: number | null) => typeof value === "number" && Number.isFinite(value) ? Math.round(value) : "—";
const probabilityLabel = (value?: number | null) => {
  const percent = probabilityValue(value);
  return typeof percent === "number" ? `${percent} %` : percent;
};

type WeatherCardDisplayProps = {
  weather: WeatherResponse | null; now: number;
  refreshing?: boolean; locating?: boolean; usingGps?: boolean; followLocation?: boolean;
  locationName?: string; locationError?: string; locationStatus?: string;
  error?: string; refreshStatus?: string; showModelInfo?: boolean;
  chooseLocation?: (gps:boolean)=>void; loadWeather?: (forceRefresh:boolean)=>void;
  setShowModelInfo?: (open:boolean)=>void; sample?: boolean;
};

/** Read-only view shared by the forecast screen and the public showcase. */
export function renderWeatherCard({
  weather, now, refreshing=false, locating=false, usingGps=false, followLocation=false,
  locationName="", locationError="", locationStatus="", error="", refreshStatus="", showModelInfo=false,
  chooseLocation=()=>{}, loadWeather=()=>{}, setShowModelInfo=()=>{}, sample=false,
}: WeatherCardDisplayProps) {
  const current = weather?.current;
  const precipitationValue = formatPrecipitation(current?.precipitation?.amount, false);
  const humidity = probabilityValue(current?.relativeHumidity);
  const precipitationExplanation = precipitationContext(current);
  const hourProbability = current?.precipitation?.probability?.percent;
  const hasHourProbability = typeof hourProbability === "number" && Number.isFinite(hourProbability);
  const timeZone = weather?.timeZone?.id || "Europe/Prague";
  const hours = nextForecastHours(weather?.hourly, now, 24);
  const temperaturePoints = forecastTemperaturePoints(hours);
  const wind = current?.wind?.speed?.value;
  const windUnit = current?.wind?.speed?.unit === "KILOMETERS_PER_HOUR" ? "km/h" : "m/s";
  const observedTime = Date.parse(weather?.observedAt || "");
  const observedPeriod = Number.isFinite(observedTime)
    ? `${weatherTime(new Date(observedTime - 15 * 60000).toISOString(), timeZone)}–${weatherTime(weather?.observedAt, timeZone)}`
    : "posledních 15 minut";

  return <section className="tile weather-card weather-card-improved" aria-label="Předpověď počasí" aria-busy={refreshing}>
    <div className="weather-location-selector" role="group" aria-label="Místo předpovědi">
      <button type="button" aria-pressed={!followLocation} onClick={() => chooseLocation(false)}>Dolní Lhota</button>
      <button type="button" aria-pressed={followLocation} disabled={!!locating} onClick={() => chooseLocation(true)}><MapPin size={16} aria-hidden="true"/><span className="weather-location-label">{locating ? "Zjišťuji polohu…" : "Moje poloha (GPS)"}</span></button>
      <button type="button" className="ui-icon-button weather-refresh-button" disabled={refreshing} onClick={() => void loadWeather(true)} aria-label="Obnovit počasí" title="Obnovit počasí"><RefreshCw size={18} />{refreshing && <span className="sr-only">Obnovuji počasí…</span>}</button>
    </div>
    {(locationError || locationStatus) && <p className="weather-precipitation-note" role="status">{locationError || locationStatus}{locationError && usingGps ? " Zobrazuji počasí pro poslední zjištěnou polohu." : ""}</p>}
    {!current ? <p className="weather-loading" role="status">{error || "Načítám předpověď…"}</p> : <>
      <div className="weather-current-grid">
        <div className="weather-current-main">
          <div className="weather-current-icon-block">
            <WeatherVisual type={current.weatherCondition?.type} size={104} className="weather-main-icon" night={weatherIsNight(current, now, timeZone)} />
            <span>{usingGps ? locationName : "Dolní Lhota u Ostravy"}</span>
          </div>
          <div className="weather-current-copy">
            <div className="weather-current-caption"><small>Aktuálně</small>{precipitationExplanation&&<button type="button" className="ui-icon-button weather-model-info" aria-label={precipitationExplanation.summary} title={precipitationExplanation.summary} aria-haspopup="dialog" onClick={()=>setShowModelInfo(true)}><Info size={20} aria-hidden="true"/></button>}</div>
            <strong className="weather-temperature">{temperatureLabel(current.temperature?.degrees)}{typeof current.temperature?.degrees === "number" ? "C" : ""}</strong>
            <span className="weather-description">{current.weatherCondition?.description?.text || weatherDescription(current.weatherCondition?.type)}</span>
            {typeof current.feelsLikeTemperature?.degrees === "number" && <small>Pocitově {temperatureLabel(current.feelsLikeTemperature.degrees)}C</small>}
          </div>
        </div>
        <div data-metric-layout="row" className="weather-stat-grid">
          <Metric className="weather-stat-card" icon={<Wind size={24}/>} label="Vítr" value={typeof wind === "number" ? Math.round(wind) : "—"} unit={typeof wind === "number" ? windUnit : undefined}/>
          <Metric className="weather-stat-card weather-precipitation-stat" title={`Aktuální odhad úhrnu srážek za ${observedPeriod}. Pravděpodobnost platí pro aktuální hodinu.`} icon={<Droplets className="weather-humidity-icon" size={24}/>} label="Srážky" value={precipitationValue} unit={precipitationValue !== "—" ? "mm" : undefined} detail={hasHourProbability ? <>Pravděp. {probabilityLabel(hourProbability)}<br/>v této hodině</> : undefined}/>
          <Metric className="weather-stat-card" icon={<Droplets className="weather-humidity-icon" size={24}/>} label="Vlhkost" value={humidity} unit={typeof humidity === "number" ? "%" : undefined}/>

        </div>
      </div>
      {precipitationExplanation&&showModelInfo&&<OverlayDialog className="weather-model-dialog" label={precipitationExplanation.summary} onDismiss={()=>setShowModelInfo(false)}><h3>{precipitationExplanation.summary}</h3><p className="weather-condition-origin">Stav podle modelu</p><p>{precipitationExplanation.text}</p><button type="button" className="run-secondary-button" onClick={()=>setShowModelInfo(false)}>Zavřít</button></OverlayDialog>}
      {hours.length > 0 ? <section className="weather-hour-section" aria-labelledby="weather-hour-heading">
        <h3 id="weather-hour-heading">Předpověď na {hours.length} hodin</h3>
        <div className="weather-hour-grid weather-hour-scroll" tabIndex={0} role="group" aria-label={`Předpověď na ${hours.length} hodin, posouvej doleva nebo doprava`}>
          {hours.map((item,index) => {
            const dateLabel = (value?: string) => value ? new Date(value).toLocaleDateString("cs-CZ",{day:"numeric",month:"numeric",timeZone}) : "";
            const day = dateLabel(item.interval?.startTime);
            const showDay = index===0 || day!==dateLabel(hours[index-1].interval?.startTime);
            const period = `${weatherTime(item.interval?.startTime, timeZone)}–${weatherTime(item.interval?.endTime, timeZone)}`;
            return <div key={item.interval?.startTime} className="weather-hour-card" title={`Předpověď ${day}, ${period}`}>
              <span className={`weather-hour-date${showDay?"":" is-placeholder"}`} aria-hidden={!showDay}>{day}</span>
              <small className="weather-hour-time">{weatherTime(item.interval?.startTime, timeZone)}</small>
              <div className="weather-hour-main"><WeatherVisual type={item.weatherCondition?.type} size={48} className="weather-hour-icon" night={weatherIsNight(item, item.interval?.startTime || now, timeZone)} /><strong>{temperatureLabel(item.temperature?.degrees)}</strong></div>
              {temperaturePoints[index]!==null && <svg className="weather-hour-trend" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><path d={`M0 ${temperaturePoints[index-1]!=null?(temperaturePoints[index-1]!+temperaturePoints[index]!)/2:temperaturePoints[index]} L50 ${temperaturePoints[index]} L100 ${temperaturePoints[index+1]!=null?(temperaturePoints[index+1]!+temperaturePoints[index]!)/2:temperaturePoints[index]}`} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke"/><circle cx="50" cy={temperaturePoints[index]!} r="2.5" fill="currentColor"/></svg>}
              <strong className="weather-hour-amount">{formatPrecipitation(item.precipitation?.amount)}</strong>
              <span>Pravděp. {probabilityLabel(item.precipitation?.probability?.percent)}</span>
            </div>;
          })}
        </div>
      </section> : <p className="weather-message">Hodinová předpověď není dostupná. Zkus obnovit počasí.</p>}

    </>}
    <div className="weather-refresh-row weather-footer">
      {sample ? <p className="weather-source">Ukázkové údaje · předpověď na 24 hodin</p> : current && <div className="weather-footer-copy"><p className="weather-source">Zdroj: {weather?.source || "Open-Meteo"} · data načtena {weatherTime(weather?.fetchedAt, timeZone)}{usingGps && <> · názvy míst © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a></>}</p><p className="weather-source">Automatická aktualizace po {WEATHER_REFRESH_MS / 60000} min</p></div>}
      {refreshStatus && <p className="weather-precipitation-note" role="status">{refreshStatus}</p>}
      {current && error && <p className="weather-refresh-error" role="status">{error} Zobrazuji poslední dostupná data.</p>}
    </div>
  </section>;
}
