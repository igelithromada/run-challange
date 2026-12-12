export type WeatherCondition = {
  type?: string;
  description?: { text?: string };
};

export type Precipitation = {
  probability?: { percent?: number | null };
  amount?: number | null;
};

export type WeatherPoint = {
  isDay?: boolean;
  temperature?: { degrees?: number };
  feelsLikeTemperature?: { degrees?: number };
  weatherCondition?: WeatherCondition;
  wind?: { speed?: { value?: number; unit?: string } };
  precipitation?: Precipitation;
  relativeHumidity?: number;
};

export type WeatherHour = {
  interval?: { startTime?: string; endTime?: string };
  isDay?: boolean;
  displayDateTime?: { hours?: number };
  temperature?: { degrees?: number };
  weatherCondition?: WeatherCondition;
  precipitation?: Precipitation;
};

export type WeatherResponse = {
  locationName?: string;
  configured: boolean;
  source?: string;
  current?: WeatherPoint;
  hourly?: WeatherHour[];
  timeZone?: { id?: string };
  fetchedAt?: string;
  observedAt?: string;
  error?: string;
};

/** Use absolute instants so midnight, DST and a different device zone work alike. */
export function upcomingWeatherHours(hours: WeatherHour[] = [], now = Date.now(), limit = 12) {
  return hours.filter(item => {
    const start = Date.parse(item.interval?.startTime || "");
    const end = Date.parse(item.interval?.endTime || "") || start + 3600000;
    return Number.isFinite(start) && end > now;
  }).sort((a, b) => Date.parse(a.interval!.startTime!) - Date.parse(b.interval!.startTime!)).slice(0, limit);
}

/** Future full-hour slots, excluding the current partial hour, then limit. */
export function nextForecastHours(hours: WeatherHour[] = [], now = Date.now(), limit = 24) {
  return upcomingWeatherHours(hours, now, hours.length).filter(item => Date.parse(item.interval?.startTime || "") > now).slice(0, limit);
}

/** Normalize the complete forecast, retaining gaps for unknown temperatures. */
export function forecastTemperaturePoints(hours: WeatherHour[]): (number|null)[] {
  const values=hours.map(hour=>typeof hour.temperature?.degrees==="number"&&Number.isFinite(hour.temperature.degrees)?hour.temperature.degrees:null);
  const known=values.filter((value):value is number=>value!==null);
  if(!known.length)return values;
  const min=Math.min(...known),max=Math.max(...known),range=Math.max(max-min,1);
  return values.map(value=>value===null?null:26-(value-min)/range*22);
}

export function formatPrecipitation(value?: number | null, includeUnit = true) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return "—";
  const amount = value > 0 && value < 0.1
    ? "< 0,1"
    : value.toLocaleString("cs-CZ", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return includeUnit ? `${amount} mm` : amount;
}

export function weatherTime(value?: string, timeZone = "Europe/Prague") {
  const date = new Date(value || "");
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit", timeZone });
}

export function weatherIsNight(item: { isDay?: boolean }, instant: string | number, timeZone = "Europe/Prague") {
  if (typeof item.isDay === "boolean") return !item.isDay;
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) return false;
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone }).format(date));
  return hour < 6 || hour >= 20;
}

/** Keep provider condition and precipitation intact; explain when they disagree. */
export function precipitationContext(current?: WeatherPoint) {
  const type=String(current?.weatherCondition?.type||"").toUpperCase();
  const amount=current?.precipitation?.amount;
  if(amount!==0)return null;
  const rain=/RAIN|DRIZZLE/.test(type),snow=/SNOW|SLEET/.test(type);
  if(!rain&&!snow)return null;
  const kind=rain?"déšť":"sněžení";
  return {
    summary:`Proč ${kind} při 0,0 mm?`,
    text:`Zdroj uvádí ${kind}, ale aktuální množství srážek odhaduje na 0,0 mm. Druh počasí a úhrn srážek jsou samostatné údaje modelu, nikoli měření přímo na tomto místě.`,
  };
}
