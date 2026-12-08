const pragueDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit",
});

export function challengeToday() {
  return pragueDate.format(new Date());
}

export function latestChallengeStart(today: string) {
  const day = new Date(today + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() + 90);
  return day.toISOString().slice(0, 10);
}
