"use client";

import { useEffect } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "./firebase";
import { getUserProfile } from "./services/users";
import type { UserData } from "../types";
import { DEFAULT_APPEARANCE, THEME_CACHE_KEY, appearanceHour, customPalette, normalizeAppearance, timeAppearanceLabel, timePeriod, weatherPalette, type Appearance } from "./appearance";

import type { WeatherResponse } from "./weather";

type CachedAppearance = Appearance & { savedAt: number; uid?: string };
let currentAppearance = DEFAULT_APPEARANCE;
let previewActive = false;
let weatherRequest: AbortController | undefined;

export function readAppearanceCache(): CachedAppearance {
  try {
    const cached = JSON.parse(localStorage.getItem(THEME_CACHE_KEY) || "null");
    return {
      ...normalizeAppearance(cached),
      savedAt: typeof cached?.savedAt === "number" ? cached.savedAt : 0,
      uid: typeof cached?.uid === "string" ? cached.uid : undefined,
    };
  } catch {
    return { ...DEFAULT_APPEARANCE, savedAt: 0 };
  }
}

function writeAppearanceCache(appearance: CachedAppearance) {
  try { localStorage.setItem(THEME_CACHE_KEY, JSON.stringify(appearance)); } catch {}
}

export function resolveAppearance(profile: UserData, uid: string): CachedAppearance {
  const local = readAppearanceCache();
  const date = profile.themeUpdatedAt;
  const savedAt = date instanceof Date ? date.getTime()
    : date && "seconds" in date ? date.seconds * 1000 + (date.nanoseconds ?? 0) / 1_000_000
    : Number(date || 0);
  if (local.uid === uid && local.savedAt > savedAt) return local;
  return { ...normalizeAppearance(profile), uid, savedAt };
}

export default function useThemeLoader() {
  useEffect(() => {
    let active = true;
    const initial = readAppearanceCache();
    applyAppearance(initial);
    const unsubscribe = onAuthStateChanged(auth, async user => {
      if (!user) return;
      const cached = readAppearanceCache();
      if (cached.uid && cached.uid !== user.uid) applyAppearance(DEFAULT_APPEARANCE);
      try {
        const profile = await getUserProfile(user.uid);
        if (!active || auth.currentUser?.uid !== user.uid || !profile) return;
        const appearance = resolveAppearance(profile, user.uid);
        writeAppearanceCache(appearance);
        applyAppearance(appearance);
      } catch (error) {
        console.error("Nepodařilo se načíst vzhled", error);
      }
    });

    function refresh() {
      if (document.visibilityState !== "visible") return;
      if (currentAppearance.theme === "auto" || currentAppearance.theme === "weather") {
        applyAppearance(currentAppearance, false);
      }
    }
    // Time-dependent palettes change on an hour boundary. Weather needs fewer refreshes.
    const interval = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      unsubscribe();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      weatherRequest?.abort();
      weatherRequest = undefined;
    };
  }, []);
}

let lastWeatherCheck = 0;
let lastWeatherSuccess = 0;

/** Reuse the successful village forecast loaded by the weather page. Never use GPS forecasts. */
export function applyVillageWeather(result: WeatherResponse) {
  if (previewActive || currentAppearance.theme !== "weather" || !result.current || result.error) return false;
  const age = Date.now() - Date.parse(result.observedAt || result.fetchedAt || "");
  if (!Number.isFinite(age) || age < -5 * 60_000 || age >= 60 * 60_000) return false;
  const hour = appearanceHour(new Date());
  const palette = weatherPalette(result.current, hour);
  if (!palette) return false;
  const root = document.documentElement;
  root.dataset.weather = palette;
  const night = result.current.isDay !== undefined ? !result.current.isDay : hour < 6 || hour >= 20;
  root.dataset.appearanceStatus = [result.current.weatherCondition?.description?.text, night ? "noc" : "den", "Dolní Lhota"].filter(Boolean).join(" · ");
  lastWeatherSuccess = Date.parse(result.observedAt || result.fetchedAt || "");
  return true;
}


export function applyAppearance(appearance: Appearance, refreshWeather = true) {
  currentAppearance = appearance;
  if (previewActive) return;
  const { theme, customColor, gradientEnabled } = appearance;
  const root = document.documentElement;
  const switchedMode = root.dataset.appearance !== theme;
  const palette = customPalette(customColor);
  const light = theme === "light" || theme === "kids" || (theme === "custom" && palette.light);
  root.dataset.theme = light ? "white" : theme;
  root.dataset.appearance = theme;
  root.toggleAttribute("data-solid-theme", !gradientEnabled);
  const hour = appearanceHour(new Date());
  if (theme === "auto" || theme === "weather") root.dataset.autoPeriod = timePeriod(hour);
  else delete root.dataset.autoPeriod;
  if (theme === "auto") root.dataset.appearanceStatus = `${timeAppearanceLabel(hour)} · čas v Dolní Lhotě`;
  else if (theme !== "weather") delete root.dataset.appearanceStatus;
  else if (switchedMode || !root.dataset.appearanceStatus) root.dataset.appearanceStatus = "Načítám počasí pro Dolní Lhotu…";
  for (const [key,value] of Object.entries(palette.variables)) {
    if(theme === "custom") root.style.setProperty(key,value);
    else root.style.removeProperty(key);
  }

  if (theme !== "weather") {
    weatherRequest?.abort();
    weatherRequest = undefined;
    lastWeatherCheck = 0;
    lastWeatherSuccess = 0;
    delete root.dataset.weather;
    return;
  }

  if (weatherRequest || (!switchedMode && !refreshWeather && Date.now() - lastWeatherCheck < 5 * 60_000)) return;
  const controller = new AbortController();
  weatherRequest = controller;
  lastWeatherCheck = Date.now();
  const timeout = window.setTimeout(() => controller.abort(), 12_000);
  void (async () => {
    try {
      const response = await fetch("/api/weather", { cache: "no-cache", signal: controller.signal });
      if (!response.ok) throw new Error("Počasí není dostupné");
      const result: WeatherResponse = await response.json();
      if (controller.signal.aborted || currentAppearance.theme !== "weather") return;
      if (!applyVillageWeather(result)) throw new Error("Počasí není aktuální");
    } catch {
      if (previewActive || weatherRequest !== controller || currentAppearance.theme !== "weather") return;
      if (root.dataset.weather && Date.now() - lastWeatherSuccess < 60 * 60_000) return;
      delete root.dataset.weather;
      root.dataset.appearanceStatus = "Počasí není dostupné · vzhled podle času";
    } finally {
      window.clearTimeout(timeout);
      if (weatherRequest === controller) weatherRequest = undefined;
    }
  })();
}

export function saveAppliedAppearance(appearance: Appearance, uid: string, savedAt: number) {
  writeAppearanceCache({ ...appearance, uid, savedAt });
  applyAppearance(appearance);
}

/** Temporary visual change only; never writes the profile or local cache. */
export function previewCustomAppearance(color: string) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return;
  previewActive = true;
  const root = document.documentElement;
  const palette=customPalette(color);
  root.dataset.theme = palette.light ? "white" : "custom";
  root.dataset.appearance = "custom";
  delete root.dataset.autoPeriod;
  delete root.dataset.weather;
  delete root.dataset.appearanceStatus;
  for(const [key,value] of Object.entries(palette.variables)) root.style.setProperty(key,value);
}
export function clearCustomPreview() {
  if (!previewActive) return;
  previewActive = false;
  applyAppearance(currentAppearance);
}
