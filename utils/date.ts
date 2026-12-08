import { DateTime } from "luxon";
export const localDate = (now: Date, zone: string) =>
  DateTime.fromJSDate(now, { zone }).toISODate()!;
export const addDuration = (
  start: Date,
  unit: string,
  count: number,
  zone: string,
) =>
  DateTime.fromJSDate(start, { zone })
    .plus(unit === "MONTH" ? { months: count } : { days: count })
    .toJSDate();
