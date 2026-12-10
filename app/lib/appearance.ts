export const THEME_CACHE_KEY = "dolni-lhota-theme-v1";
export const DEFAULT_COLOR = "#36D1DC";
export const THEMES = ["default", "light", "dark", "auto", "weather", "kids", "custom"] as const;
export type Theme = typeof THEMES[number];

export type Appearance = { theme: Theme; customColor: string; gradientEnabled: boolean };
export const DEFAULT_APPEARANCE: Appearance = { theme: "default", customColor: DEFAULT_COLOR, gradientEnabled: true };

export function normalizeAppearance(value?: { theme?: unknown; customColor?: unknown; gradientEnabled?: unknown } | null): Appearance {
  const theme = value?.theme === "white" ? "light" : value?.theme;
  return {
    theme: THEMES.find(option => option === theme) ?? "default",
    customColor: typeof value?.customColor === "string" && /^#[0-9a-f]{6}$/i.test(value.customColor) ? value.customColor : DEFAULT_COLOR,
    gradientEnabled: value?.gradientEnabled !== false,
  };
}

export const APPEARANCE_TIME_ZONE = "Europe/Prague";
export const LIGHT_SURFACE_LUMINANCE = 0.179;
const appearanceClock = new Intl.DateTimeFormat("cs-CZ", { timeZone: APPEARANCE_TIME_ZONE, hour: "numeric", hourCycle: "h23" });

export function appearanceHour(date: Date) {
  return Number(appearanceClock.format(date));
}

export function colorLuminance(color: string) {
  const channels = [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16) / 255);
  const [r, g, b] = channels.map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b;
}
export function isLightCustomColor(color: string) {
  return colorLuminance(color) >= LIGHT_SURFACE_LUMINANCE;
}

/** Preserve the usual dark ink on bright swatches, but use black near the contrast boundary. */
export function customPreviewInk(color: string) {
  const luminance = colorLuminance(color);
  if (!isLightCustomColor(color)) return "#ffffff";
  return (luminance + .05) / (colorLuminance("#17212b") + .05) >= 4.5 ? "#17212b" : "#000000";
}

export const TIME_PERIODS = [
  [6, "noc"], [8, "svitani"], [12, "rano"], [17, "odpoledne"], [20, "soumrak"], [24, "noc"],
] as const;

const timeLabels = { noc: "Noc", svitani: "Svítání", rano: "Dopoledne", odpoledne: "Odpoledne", soumrak: "Večer" };

export function timePeriod(hour: number) {
  return TIME_PERIODS.find(([end]) => hour < end)?.[1] ?? "noc";
}

export function timeAppearanceLabel(hour: number) {
  return timeLabels[timePeriod(hour)];
}

export function weatherPalette(current: {
  isDay?: boolean;
  weatherCondition?: { type?: string };
}, hour: number) {
  const type = current.weatherCondition?.type?.toUpperCase();
  if (!type || type === "UNKNOWN") return null;
  const night = current.isDay === false || (current.isDay === undefined && (hour < 6 || hour >= 20));
  if (type.includes("THUNDER")) return "storm";
  if (/SNOW|SLEET|HAIL/.test(type)) return night ? "snow-night" : "snow";
  if (/RAIN|DRIZZLE/.test(type)) return night ? "rain-night" : "rain";
  if (type.includes("FOG")) return "fog";
  if (type === "PARTLY_CLOUDY") return night ? "partly-night" : "partly";
  if (type.includes("CLOUD")) return night ? "cloudy-night" : "cloudy";
  return night ? "night" : "clear";
}
