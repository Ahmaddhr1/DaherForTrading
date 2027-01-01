// The browser sends its time zone (?tz=Asia/Beirut) so a report's days and
// months are the shop's own, not the server's. Anything unknown means UTC.
export function timeZoneFrom(searchParams) {
  const tz = searchParams.get("tz");
  try {
    if (tz) return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).resolvedOptions().timeZone;
  } catch {}
  return "UTC";
}

const LENGTH = { day: 10, month: 7, year: 4 };
// "2027-01-31", "2027-01" or "2027" for a date, as seen in that time zone.
export function periodKey(date, granularity, timeZone = "UTC") {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(date)).slice(0, LENGTH[granularity] || 10);
}

export const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
