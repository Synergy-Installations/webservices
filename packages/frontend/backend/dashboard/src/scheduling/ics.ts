import { DateTime } from "luxon";
import { TZ } from "./dates";

/**
 * Minimal, dependency-free iCalendar (RFC 5545) support for the
 * Montagekalender — just enough to
 *   1. export a team's confirmed bookings as a subscribable feed, and
 *   2. read "busy" days from a team's own calendar feed (Google / iCloud /
 *      Outlook secret iCal URL).
 *
 * Supported on import: VEVENT with DTSTART/DTEND/DURATION (all-day, UTC,
 * TZID and floating times), STATUS:CANCELLED and TRANSP:TRANSPARENT (ignored),
 * EXDATE, RECURRENCE-ID overrides and RRULE with FREQ=DAILY/WEEKLY/MONTHLY/
 * YEARLY + INTERVAL, COUNT, UNTIL and (weekly) BYDAY. Rules using other BY*
 * parts (e.g. "2nd Monday of the month") only contribute their first
 * occurrence.
 */

/* ------------------------------------------------------------------ */
/* Parsing                                                            */
/* ------------------------------------------------------------------ */

interface IcsProperty {
  name: string;
  params: Record<string, string>;
  value: string;
}

interface IcsDate {
  /** Start of the instant / day in Europe/Vienna. */
  dt: DateTime;
  allDay: boolean;
}

export interface IcsEvent {
  uid: string;
  start: IcsDate;
  /** Exclusive end. */
  end: IcsDate;
  rrule?: Record<string, string>;
  exdates: string[]; // ISO of the original start (millis-precision)
  recurrenceId?: string; // ISO of the overridden occurrence's original start
  cancelled: boolean;
  transparent: boolean;
}

function unfold(text: string): string[] {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\n[ \t]/g, "")
    .split("\n")
    .filter((l) => l.length > 0);
}

function parseLine(line: string): IcsProperty | null {
  // NAME;PARAM=a;PARAM2="b:c":VALUE — the first ':' outside quotes splits.
  let inQuotes = false;
  let colon = -1;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === ":" && !inQuotes) {
      colon = i;
      break;
    }
  }
  if (colon < 0) return null;
  const head = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const [rawName, ...rawParams] = head.split(";");
  const params: Record<string, string> = {};
  for (const p of rawParams) {
    const eq = p.indexOf("=");
    if (eq > 0) {
      params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/"/g, "");
    }
  }
  return { name: rawName.toUpperCase(), params, value };
}

function parseDate(prop: IcsProperty): IcsDate | null {
  const v = prop.value.trim();
  if (prop.params.VALUE === "DATE" || /^\d{8}$/.test(v)) {
    const dt = DateTime.fromFormat(v.slice(0, 8), "yyyyMMdd", { zone: TZ });
    return dt.isValid ? { dt, allDay: true } : null;
  }
  const m = v.match(/^(\d{8}T\d{6})(Z?)$/);
  if (!m) return null;
  const zone = m[2] ? "utc" : prop.params.TZID || TZ;
  let dt = DateTime.fromFormat(m[1], "yyyyMMdd'T'HHmmss", { zone });
  // Unknown (e.g. Windows) TZID names → treat as local Vienna time.
  if (!dt.isValid) {
    dt = DateTime.fromFormat(m[1], "yyyyMMdd'T'HHmmss", { zone: TZ });
  }
  return dt.isValid ? { dt: dt.setZone(TZ), allDay: false } : null;
}

function parseDuration(value: string): Record<string, number> | null {
  const m = value.match(
    /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/
  );
  if (!m) return null;
  const sign = m[1] === "-" ? -1 : 1;
  return {
    weeks: sign * Number(m[2] ?? 0),
    days: sign * Number(m[3] ?? 0),
    hours: sign * Number(m[4] ?? 0),
    minutes: sign * Number(m[5] ?? 0),
    seconds: sign * Number(m[6] ?? 0),
  };
}

export function parseIcs(text: string): IcsEvent[] {
  const events: IcsEvent[] = [];
  let current: IcsProperty[] | null = null;
  let depth = 0; // nested components inside VEVENT (VALARM)

  for (const line of unfold(text)) {
    const prop = parseLine(line);
    if (!prop) continue;
    if (prop.name === "BEGIN") {
      if (prop.value.toUpperCase() === "VEVENT" && current === null) {
        current = [];
        depth = 0;
      } else if (current) depth++;
      continue;
    }
    if (prop.name === "END") {
      if (current && depth > 0) depth--;
      else if (current && prop.value.toUpperCase() === "VEVENT") {
        const ev = toEvent(current);
        if (ev) events.push(ev);
        current = null;
      }
      continue;
    }
    if (current && depth === 0) current.push(prop);
  }
  return events;
}

function toEvent(props: IcsProperty[]): IcsEvent | null {
  const get = (n: string) => props.find((p) => p.name === n);
  const dtStartProp = get("DTSTART");
  if (!dtStartProp) return null;
  const start = parseDate(dtStartProp);
  if (!start) return null;

  let end: IcsDate | null = null;
  const dtEndProp = get("DTEND");
  const durProp = get("DURATION");
  if (dtEndProp) end = parseDate(dtEndProp);
  if (!end && durProp) {
    const dur = parseDuration(durProp.value.trim());
    if (dur) end = { dt: start.dt.plus(dur), allDay: start.allDay };
  }
  if (!end || end.dt <= start.dt) {
    // RFC 5545: all-day without end lasts one day; timed without end is instant.
    end = start.allDay
      ? { dt: start.dt.plus({ days: 1 }), allDay: true }
      : { dt: start.dt.plus({ minutes: 1 }), allDay: false };
  }

  const rruleProp = get("RRULE");
  let rrule: Record<string, string> | undefined;
  if (rruleProp) {
    rrule = {};
    for (const part of rruleProp.value.split(";")) {
      const [k, v] = part.split("=");
      if (k && v) rrule[k.toUpperCase()] = v.toUpperCase();
    }
  }

  const exdates: string[] = [];
  for (const p of props.filter((p) => p.name === "EXDATE")) {
    for (const v of p.value.split(",")) {
      const d = parseDate({ ...p, value: v });
      if (d) exdates.push(d.dt.toMillis().toString());
    }
  }

  const ridProp = get("RECURRENCE-ID");
  const rid = ridProp ? parseDate(ridProp) : null;

  return {
    uid: get("UID")?.value ?? "",
    start,
    end,
    rrule,
    exdates,
    recurrenceId: rid ? rid.dt.toMillis().toString() : undefined,
    cancelled: get("STATUS")?.value.trim().toUpperCase() === "CANCELLED",
    transparent: get("TRANSP")?.value.trim().toUpperCase() === "TRANSPARENT",
  };
}

/* ------------------------------------------------------------------ */
/* Recurrence expansion + busy days                                   */
/* ------------------------------------------------------------------ */

const WEEKDAYS: Record<string, number> = {
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
  SU: 7,
};

const MAX_OCCURRENCES = 2000;

/** Occurrence start times of `ev` that begin before `until`. */
function occurrenceStarts(ev: IcsEvent, until: DateTime): DateTime[] {
  const first = ev.start.dt;
  if (!ev.rrule) return [first];

  const r = ev.rrule;
  const freq = r.FREQ;
  const interval = Math.max(1, Number(r.INTERVAL) || 1);
  const count = r.COUNT ? Number(r.COUNT) : Infinity;
  const untilRule = r.UNTIL
    ? parseDate({
        name: "UNTIL",
        params: {},
        value: r.UNTIL,
      })?.dt
    : undefined;
  const hardEnd =
    untilRule && untilRule < until ? untilRule.plus({ seconds: 1 }) : until;

  // Only BYDAY on weekly rules is expanded; anything else → first occurrence.
  const unsupported =
    Object.keys(r).some((k) => k.startsWith("BY") && k !== "BYDAY") ||
    (r.BYDAY !== undefined && freq !== "WEEKLY");
  if (unsupported) return [first];

  const out: DateTime[] = [];
  const push = (d: DateTime) => {
    if (out.length < count && d >= first && d < hardEnd) out.push(d);
  };

  if (freq === "WEEKLY" && r.BYDAY) {
    const days = r.BYDAY.split(",")
      .map((d) => WEEKDAYS[d.slice(-2)])
      .filter(Boolean)
      .sort();
    let weekStart = first.startOf("week"); // Monday
    for (let i = 0; i < MAX_OCCURRENCES && weekStart < hardEnd; i++) {
      for (const wd of days) {
        const d = weekStart.plus({ days: wd - 1 }).set({
          hour: first.hour,
          minute: first.minute,
          second: first.second,
        });
        push(d);
        if (out.length >= count) return out;
      }
      weekStart = weekStart.plus({ weeks: interval });
    }
    return out;
  }

  const unit =
    freq === "DAILY"
      ? "days"
      : freq === "WEEKLY"
        ? "weeks"
        : freq === "MONTHLY"
          ? "months"
          : freq === "YEARLY"
            ? "years"
            : null;
  if (!unit) return [first];
  for (let i = 0; i < MAX_OCCURRENCES; i++) {
    const d = first.plus({ [unit]: i * interval });
    if (d >= hardEnd || out.length >= count) break;
    push(d);
  }
  return out;
}

/**
 * Date-keys ("YYYY-MM-DD", Vienna) within [fromKey, toKey] on which the feed
 * has at least one busy event. With `allDayOnly`, only all-day / multi-day
 * events count (a 1-hour appointment does not block a Montage day).
 */
export function busyDateKeys(
  events: IcsEvent[],
  opts: { fromKey: string; toKey: string; allDayOnly: boolean }
): string[] {
  const from = DateTime.fromISO(opts.fromKey, { zone: TZ });
  const toExcl = DateTime.fromISO(opts.toKey, { zone: TZ }).plus({ days: 1 });
  const days = new Set<string>();

  // Overridden occurrences (RECURRENCE-ID) replace the master's occurrence.
  const overridden = new Map<string, Set<string>>();
  for (const ev of events) {
    if (ev.recurrenceId) {
      const set = overridden.get(ev.uid) ?? new Set<string>();
      set.add(ev.recurrenceId);
      overridden.set(ev.uid, set);
    }
  }

  for (const ev of events) {
    if (ev.cancelled || ev.transparent) continue;
    const spansFullDay =
      ev.start.allDay || ev.end.dt.diff(ev.start.dt, "hours").hours >= 24;
    if (opts.allDayOnly && !spansFullDay) continue;

    const length = ev.end.dt.diff(ev.start.dt);
    const skip = new Set<string>(ev.exdates);
    if (!ev.recurrenceId) {
      overridden.get(ev.uid)?.forEach((id) => skip.add(id));
    }

    for (const s of occurrenceStarts(ev, toExcl)) {
      if (skip.has(s.toMillis().toString())) continue;
      const e = s.plus(length);
      if (e <= from || s >= toExcl) continue;
      // Every Vienna calendar day the occurrence touches (end exclusive).
      let day = (s < from ? from : s).startOf("day");
      const lastInstant = e.minus({ milliseconds: 1 });
      for (let i = 0; i < 400 && day <= lastInstant && day < toExcl; i++) {
        days.add(day.toISODate()!);
        day = day.plus({ days: 1 });
      }
    }
  }
  return Array.from(days).sort();
}

/* ------------------------------------------------------------------ */
/* Export                                                             */
/* ------------------------------------------------------------------ */

export interface IcsExportEvent {
  uid: string;
  /** Inclusive first / last date-key of an all-day span. */
  startKey: string;
  endKey: string;
  summary: string;
  location?: string;
  description?: string;
  url?: string;
  updatedAt?: Date;
  /** For files sent by mail: a higher number replaces the entry. */
  sequence?: number;
  isCancelled?: boolean;
  organizer?: { name: string; email: string };
}

function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Fold to 75 octets per RFC 5545 §3.1 (approximated by characters). */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = " " + rest.slice(74);
  }
  out.push(rest);
  return out.join("\r\n");
}

const icsDate = (key: string) => key.replace(/-/g, "");
const icsStamp = (d: Date) =>
  DateTime.fromJSDate(d).toUTC().toFormat("yyyyMMdd'T'HHmmss'Z'");

export function buildIcs(
  calendarName: string,
  events: IcsExportEvent[],
  method: "PUBLISH" | "CANCEL" = "PUBLISH"
): string {
  const now = new Date();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Synergie Montagen//Montagekalender//DE",
    "CALSCALE:GREGORIAN",
    `METHOD:${method}`,
    `X-WR-CALNAME:${escapeText(calendarName)}`,
    `X-WR-TIMEZONE:${TZ}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];
  for (const ev of events) {
    const endExcl = DateTime.fromISO(ev.endKey, { zone: TZ })
      .plus({ days: 1 })
      .toISODate()!;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${ev.uid}`,
      `DTSTAMP:${icsStamp(ev.updatedAt ?? now)}`,
      `DTSTART;VALUE=DATE:${icsDate(ev.startKey)}`,
      `DTEND;VALUE=DATE:${icsDate(endExcl)}`,
      `SUMMARY:${escapeText(ev.summary)}`
    );
    if (ev.location) lines.push(`LOCATION:${escapeText(ev.location)}`);
    if (ev.description) lines.push(`DESCRIPTION:${escapeText(ev.description)}`);
    if (ev.url) lines.push(`URL:${ev.url}`);
    if (ev.sequence !== undefined) lines.push(`SEQUENCE:${ev.sequence}`);
    if (ev.isCancelled !== undefined) {
      lines.push(`STATUS:${ev.isCancelled ? "CANCELLED" : "CONFIRMED"}`);
    }
    if (ev.organizer) {
      lines.push(
        `ORGANIZER;CN="${ev.organizer.name.replace(/"/g, "")}":mailto:${ev.organizer.email}`
      );
    }
    lines.push("TRANSP:OPAQUE", "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Group sorted date-keys into runs of consecutive calendar days. */
export function consecutiveRuns(keys: string[]): [string, string][] {
  const sorted = [...keys].sort();
  const runs: [string, string][] = [];
  for (const k of sorted) {
    const last = runs[runs.length - 1];
    if (
      last &&
      DateTime.fromISO(last[1], { zone: TZ }).plus({ days: 1 }).toISODate() ===
        k
    ) {
      last[1] = k;
    } else {
      runs.push([k, k]);
    }
  }
  return runs;
}
