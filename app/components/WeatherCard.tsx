"use client";
import { applyVillageWeather } from "../lib/useThemeLoader";
import Metric from "./Metric";
import OverlayDialog from "./OverlayDialog";

import { useCallback, useEffect, useRef, useState } from "react";
import { Wind, Droplets, RefreshCw, MapPin, Info } from "lucide-react";
import type { WeatherResponse } from "../lib/weather";
import {fetchVillageWeather} from "../lib/villageWeatherClient";
import { precipitationContext, formatPrecipitation, nextForecastHours, forecastTemperaturePoints, weatherIsNight, weatherTime } from "../lib/weather";
import { auth } from "../lib/firebase";
import { weatherCoordinates, weatherLocationMoved } from "../lib/weatherLocation";
import { coordinatesLabel, locationErrorMessage } from "../lib/location";
import WeatherVisual, { weatherDescription } from "./WeatherVisual";

const REFRESH_MS = 15 * 60 * 1000;
const GPS_CHECK_MS = 60 * 1000;
const temperatureLabel = (value?: number) => typeof value === "number" && Number.isFinite(value) ? `${Math.round(value)}°` : "—";
const probabilityValue = (value?: number | null) => typeof value === "number" && Number.isFinite(value) ? Math.round(value) : "—";
const probabilityLabel = (value?: number | null) => {
  const percent = probabilityValue(value);
  return typeof percent === "number" ? `${percent} %` : percent;
};

export default function WeatherCard() {
  const [weather, setWeather] = useState<WeatherResponse | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [refreshStatus, setRefreshStatus] = useState("");
  const [locating, setLocating] = useState(false);
  const [usingGps, setUsingGps] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [locationStatus, setLocationStatus] = useState("");
  const [locationName, setLocationName] = useState("");
  const [followLocation, setFollowLocation] = useState(false);
  const [showModelInfo, setShowModelInfo] = useState(false);
  const locationRequest = useRef<AbortController | null>(null);
  const locateRef = useRef<(position?: GeolocationPosition) => void>(() => {});
  const locationRef = useRef<{ lat: number; lon: number } | null>(null);
  const locationVersion = useRef(0);
  const lastObserved = useRef<string | undefined>(undefined);
  const mounted = useRef(false);
  const request = useRef<AbortController | null>(null);
  const lastAttempt = useRef(0);
  const lastGpsCheck = useRef(0);

  const loadWeather = useCallback(async (forceRefresh = false) => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    lastAttempt.current = Date.now();
    setRefreshing(true);
    setRefreshStatus("");
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    try {
      // Explicit refresh bypasses both the CDN and the upstream Next.js cache.
      const query = new URLSearchParams();
      if (locationRef.current) { query.set("lat", String(locationRef.current.lat)); query.set("lon", String(locationRef.current.lon)); }
      if (forceRefresh) { query.set("refresh", "1"); query.set("request", String(Date.now())); }
      const result: WeatherResponse = !locationRef.current ? await fetchVillageWeather(controller.signal,forceRefresh) : await (async()=>{
        const response = await fetch(`/api/weather?${query}`, { cache: forceRefresh ? "no-store" : "no-cache", signal: controller.signal });
        const data:WeatherResponse=await response.json();
        if (!response.ok || data.error || !data.current) throw new Error(data.error || "Počasí se nepodařilo načíst.");
        return data;
      })();
      if (mounted.current && request.current === controller) {
        if (forceRefresh) setRefreshStatus(lastObserved.current && lastObserved.current === result.observedAt
          ? `Novější údaje zatím nejsou dostupné · čas dat ${weatherTime(result.observedAt, result.timeZone?.id)}`
          : `Počasí obnoveno · čas dat ${weatherTime(result.observedAt, result.timeZone?.id)}`);
        lastObserved.current = result.observedAt;
        if (!locationRef.current) applyVillageWeather(result);
        setWeather(result);
        setNow(Date.now());
        setError("");
      }
    } catch (cause) {
      if (mounted.current && request.current === controller) setError(cause instanceof Error && cause.name !== "AbortError" ? cause.message : "Počasí se nepodařilo načíst. Zkus to znovu.");
    } finally {
      window.clearTimeout(timeout);
      if (request.current === controller) {
        request.current = null;
        if (mounted.current) setRefreshing(false);
      }
    }
  }, []);

  const chooseLocation = (gps: boolean, knownPosition?: GeolocationPosition) => {
    const version = ++locationVersion.current;
    locationRequest.current?.abort();
    setLocationError(""); setError(""); setRefreshStatus("");
    setFollowLocation(gps);
    if (!gps) {
      request.current?.abort(); request.current = null;
      locationRef.current = null; lastObserved.current = undefined;
      setUsingGps(false); setLocating(false); setLocationStatus(""); setLocationName(""); setWeather(null);
      void loadWeather(); return;
    }
    if (!("geolocation" in navigator)) { setLocationError("Telefon nepodporuje určení polohy."); setFollowLocation(false); return; }
    setLocating(true); setLocationStatus("Zjišťuji polohu GPS…");
    const acceptPosition = (position: GeolocationPosition) => {
      if (!mounted.current || version !== locationVersion.current) return;
      const coords = weatherCoordinates(position.coords.latitude, position.coords.longitude);
      const changed = !locationRef.current || coords.lat !== locationRef.current.lat || coords.lon !== locationRef.current.lon;
      setLocating(false); setUsingGps(true); setLocationError("");
      setLocationStatus(`Poloha dostupná · přesnost přibližně ${Math.max(1, Math.round(position.coords.accuracy))} m`);
      if (changed) {
        request.current?.abort(); request.current = null;
        locationRef.current = coords; lastObserved.current = undefined;
        setWeather(null); setLocationName(coordinatesLabel(coords.lat, coords.lon));
        void loadWeather();
      }
      // Resolve on selection/retry or a meaningful move, never for stationary GPS checks.
      const controller = new AbortController(); locationRequest.current = controller;
      void (async () => {
        try {
          const token = await auth.currentUser?.getIdToken();
          if (!token || controller.signal.aborted) return;
          const response = await fetch(`/api/weather/location?v=2&lat=${coords.lat}&lon=${coords.lon}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-cache", signal: controller.signal });
          const result = await response.json();
          if (mounted.current && version === locationVersion.current && !controller.signal.aborted && response.ok && result.name) setLocationName(result.name);
        } catch { /* Coordinate label remains available if the place name cannot be resolved. */ }
      })();
    };
    const rejectPosition = (cause: GeolocationPositionError) => {
      if (!mounted.current || version !== locationVersion.current) return;
      setLocating(false); setLocationStatus(""); setLocationError(locationErrorMessage(cause.code));
    };
    if (knownPosition) acceptPosition(knownPosition);
    else {
      lastGpsCheck.current = Date.now();
      navigator.geolocation.getCurrentPosition(acceptPosition, rejectPosition, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
    }
  };
  useEffect(() => { locateRef.current = position => chooseLocation(true, position); });

  useEffect(() => {
    if (!followLocation || !navigator.geolocation) return;
    let active = true, pending = false;
    let permission: PermissionStatus | undefined;
    const check = () => {
      const now = Date.now();
      if (!active || pending || document.visibilityState === "hidden" || now - lastGpsCheck.current < GPS_CHECK_MS) return;
      lastGpsCheck.current = now;
      const version = locationVersion.current;
      pending = true;
      navigator.geolocation.getCurrentPosition(position => {
        pending = false; if (!active || version !== locationVersion.current) return;
        setLocationError(""); setLocationStatus(`Poloha dostupná · přesnost přibližně ${Math.max(1, Math.round(position.coords.accuracy))} m`);
        const coords = weatherCoordinates(position.coords.latitude, position.coords.longitude);
        if (weatherLocationMoved(locationRef.current, coords)) locateRef.current(position);
      }, cause => {
        pending = false; if (!active || version !== locationVersion.current) return;
        setLocationStatus(""); setLocationError(locationErrorMessage(cause.code));
      }, { enableHighAccuracy: true, maximumAge: 30000, timeout: 6000 });
    };
    void navigator.permissions?.query({ name: "geolocation" }).then(result => {
      if (!active) return; permission = result;
      permission.onchange = () => { if (permission?.state === "denied") { setLocationStatus(""); setLocationError(locationErrorMessage(1)); } else check(); };
    }).catch(() => {});
    const timer = window.setInterval(check, GPS_CHECK_MS);
    window.addEventListener("focus", check); document.addEventListener("visibilitychange", check);
    return () => { active = false; window.clearInterval(timer); if (permission) permission.onchange = null; window.removeEventListener("focus", check); document.removeEventListener("visibilitychange", check); };
  }, [followLocation]);

  useEffect(() => {
    mounted.current = true;
    void loadWeather();
    // Advance the first visible hour even while the page remains open.
    const clock = window.setInterval(() => setNow(Date.now()), 30000);
    const refresh = window.setInterval(() => {
      if (document.visibilityState !== "hidden" && Date.now() - lastAttempt.current >= REFRESH_MS) void loadWeather();
    }, REFRESH_MS);
    const resume = () => {
      if (document.visibilityState === "hidden") return;
      setNow(Date.now());
      if (Date.now() - lastAttempt.current >= REFRESH_MS) void loadWeather();
    };
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", resume);
    function abortRequests() {
      mounted.current = false;
      ++locationVersion.current;
      locationRequest.current?.abort();
      request.current?.abort();
      request.current = null;
    }
    return () => {
      abortRequests();
      window.clearInterval(clock);
      window.clearInterval(refresh);
      window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [loadWeather]);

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
      {current && <div className="weather-footer-copy"><p className="weather-source">Zdroj: {weather?.source || "Open-Meteo"} · data načtena {weatherTime(weather?.fetchedAt, timeZone)}{usingGps && <> · názvy míst © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a></>}</p><p className="weather-source">Automatická aktualizace po {REFRESH_MS / 60000} min</p></div>}
      {refreshStatus && <p className="weather-precipitation-note" role="status">{refreshStatus}</p>}
      {current && error && <p className="weather-refresh-error" role="status">{error} Zobrazuji poslední dostupná data.</p>}
    </div>
  </section>;
}
