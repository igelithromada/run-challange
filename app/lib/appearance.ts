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


/** One palette for every custom seed. Preserve the seed; adapt only derived
 * surfaces near the contrast boundary, so shared text remains readable. */
export function customPalette(seed: string) {
  const mix = (a: string, b: string, t: number) => "#" + [1,3,5].map(i =>
    Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,"0")).join("");
  const lum = (c: string) => [1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255)
    .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
    .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
  const contrast = (a: string,b: string) => (Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
  const light = lum(seed)>=.179;
  const ink = light?"#000000":"#ffffff";
  const opposite = light?"#ffffff":"#000000";
  const ensure = (color: string, against: string[], ratio: number, toward: string) => {
    const backgrounds=against.map(lum);
    for(let i=0;i<=100;i++){
      const candidate=mix(color,toward,i/100);
      const candidateLum=lum(candidate);
      if(backgrounds.every(bg=>(Math.max(candidateLum,bg)+.05)/(Math.min(candidateLum,bg)+.05)>=ratio))return candidate;
    }
    return toward;
  };
  // Common layer ratios: darker than the seed, unless black or contrast limits
  // require a small lightening correction.
  const surface = (amount: number) => ensure(mix(seed,"#000000",amount),[ink],4.5,opposite);
  // Reduce only vivid custom card tints; leave the selected base, page gradient
  // and form field colors unchanged. Keep light/dark contrast correction.
  const channels=[1,3,5].map(i=>parseInt(seed.slice(i,i+2),16));
  const chroma=(Math.max(...channels)-Math.min(...channels))/255;
  const gray=Math.round(channels[0]*.2126+channels[1]*.7152+channels[2]*.0722).toString(16).padStart(2,"0");
  const cardSeed=mix(seed,"#"+gray.repeat(3),Math.max(0,(chroma-.55)/.45)*.13);
  const cardSurface=(amount:number)=>ensure(mix(cardSeed,"#000000",amount),[ink],4.5,opposite);
  const card=cardSurface(.18), inner=cardSurface(.29), hover=cardSurface(.34), selected=cardSurface(.38);
  const field=surface(.24), overlay=surface(.18);
  const end=surface(.13);
  const surfaces=[seed,end,card,inner,hover,selected,field,overlay];
  const accent=ensure(mix(seed,ink,.65),surfaces,4.5,ink);
  const border=ensure(mix(seed,ink,.45),surfaces,3,ink);
  const muted=ensure(mix(seed,ink,.72),surfaces,4.5,ink);
  const buttonInk=contrast(accent,"#ffffff")>=4.5?"#ffffff":"#000000";
  const iconColors={run:"#ef985c",walk:"#b4cf65",squat:"#db8bb4",pushup:"#b6a0db",award:"#e5bf68",target:"#65bc89",community:"#65b5e5",distance:"#62d8d1",calendar:"#9da9c9",time:"#a5c9ff",pace:"#f4df76",repetitions:"#8889ff",progress:"#a4f0cf",camera:"#ff817a",records:"#c8b49a"};
  const iconVariables=Object.fromEntries(Object.entries(iconColors).map(([name,color])=>["--custom-icon-"+name,ensure(color,surfaces,3,ink)]));
  return {light,variables:{
    ...iconVariables,
    "--custom-theme-color":seed,"--custom-end":end,"--custom-card":card,
    "--custom-inner":inner,"--custom-hover":hover,"--custom-selected":selected,
    "--custom-field":field,"--custom-overlay":overlay,"--custom-ink":ink,
    "--custom-muted":muted,"--custom-accent":accent,"--custom-border":border,
    "--custom-button-ink":buttonInk
  }};
}

