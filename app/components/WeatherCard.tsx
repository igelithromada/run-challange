"use client";
import { applyVillageWeather } from "../lib/useThemeLoader";
import { renderWeatherCard as WeatherCardView, WEATHER_REFRESH_MS as REFRESH_MS } from "./WeatherCardDisplay";

import { useCallback, useEffect, useRef, useState } from "react";
import type { WeatherResponse } from "../lib/weather";
import {fetchVillageWeather} from "../lib/villageWeatherClient";
import { weatherTime } from "../lib/weather";
import { auth } from "../lib/firebase";
import { weatherCoordinates, weatherLocationMoved } from "../lib/weatherLocation";
import { coordinatesLabel, locationErrorMessage } from "../lib/location";

const GPS_CHECK_MS = 60 * 1000;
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
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Starting external weather I/O updates its pending status and supports cancellation.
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

  return <WeatherCardView weather={weather} now={now} refreshing={refreshing} locating={locating} usingGps={usingGps} followLocation={followLocation} locationName={locationName} locationError={locationError} locationStatus={locationStatus} error={error} refreshStatus={refreshStatus} showModelInfo={showModelInfo} chooseLocation={chooseLocation} loadWeather={loadWeather} setShowModelInfo={setShowModelInfo}/>;
}

