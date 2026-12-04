import { describe, it, expect } from "vitest";
import { parseIcs, busyDateKeys, buildIcs, consecutiveRuns } from "../ics";

const wrap = (...events: string[]) =>
  [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    ...events.flatMap((e) => [
      "BEGIN:VEVENT",
      ...e.trim().split("\n"),
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ].join("\r\n");

const busy = (
  ics: string,
  allDayOnly = false,
  fromKey = "2026-12-01",
  toKey = "2026-12-31"
) => busyDateKeys(parseIcs(ics), { fromKey, toKey, allDayOnly });

describe("ics import", () => {
  it("multi-day all-day event (DTEND exclusive)", () => {
    const ics = wrap(`UID:a
DTSTART;VALUE=DATE:20261207
DTEND;VALUE=DATE:20261210
SUMMARY:Urlaub`);
    expect(busy(ics)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09"]);
  });

  it("all-day without DTEND lasts one day", () => {
    expect(busy(wrap("UID:a\nDTSTART;VALUE=DATE:20261207"))).toEqual([
      "2026-12-07",
    ]);
  });

  it("timed events count unless allDayOnly", () => {
    const ics = wrap(`UID:a
DTSTART;TZID=Europe/Vienna:20261203T080000
DTEND;TZID=Europe/Vienna:20261203T090000`);
    expect(busy(ics)).toEqual(["2026-12-03"]);
    expect(busy(ics, true)).toEqual([]);
  });

  it("UTC times are converted to Vienna days", () => {
    // 23:30Z on Dec 3 = 00:30 on Dec 4 in Vienna
    const ics = wrap(`UID:a
DTSTART:20261203T233000Z
DTEND:20261203T234500Z`);
    expect(busy(ics)).toEqual(["2026-12-04"]);
  });

  it("ignores cancelled and transparent (free) events", () => {
    const ics = wrap(
      "UID:a\nDTSTART;VALUE=DATE:20261207\nSTATUS:CANCELLED",
      "UID:b\nDTSTART;VALUE=DATE:20261208\nTRANSP:TRANSPARENT"
    );
    expect(busy(ics)).toEqual([]);
  });

  it("expands weekly BYDAY rules with COUNT and EXDATE", () => {
    const ics = wrap(`UID:a
DTSTART;VALUE=DATE:20261204
RRULE:FREQ=WEEKLY;BYDAY=FR;COUNT=3
EXDATE;VALUE=DATE:20261211`);
    expect(busy(ics)).toEqual(["2026-12-04", "2026-12-18"]);
  });

  it("expands daily rules with UNTIL and respects the window", () => {
    const ics = wrap(`UID:a
DTSTART;VALUE=DATE:20261129
RRULE:FREQ=DAILY;UNTIL=20261202`);
    expect(busy(ics)).toEqual(["2026-12-01", "2026-12-02"]);
  });

  it("RECURRENCE-ID override replaces the master occurrence", () => {
    const ics = wrap(
      `UID:x
DTSTART;VALUE=DATE:20261207
RRULE:FREQ=WEEKLY;COUNT=2`,
      `UID:x
RECURRENCE-ID;VALUE=DATE:20261214
DTSTART;VALUE=DATE:20261216`
    );
    expect(busy(ics)).toEqual(["2026-12-07", "2026-12-16"]);
  });

  it("handles folded lines and DURATION", () => {
    const ics = wrap(`UID:a
DTSTART;VALUE=DATE:202612
 07
DURATION:P2D`);
    expect(busy(ics)).toEqual(["2026-12-07", "2026-12-08"]);
  });

  it("ignores nested VALARM components", () => {
    const ics = wrap(`UID:a
DTSTART;VALUE=DATE:20261207
BEGIN:VALARM
TRIGGER:-PT15M
DTSTART:20990101T000000Z
END:VALARM`);
    expect(busy(ics)).toEqual(["2026-12-07"]);
  });
});

describe("ics export", () => {
  it("builds all-day events with exclusive DTEND and escaped text", () => {
    const out = buildIcs("Team A", [
      {
        uid: "b1@synergie.cc",
        startKey: "2026-12-07",
        endKey: "2026-12-08",
        summary: "Montage: Muster, 12 kWp",
        location: "Hauptstraße 1; Wien",
      },
    ]);
    expect(out).toContain("DTSTART;VALUE=DATE:20261207");
    expect(out).toContain("DTEND;VALUE=DATE:20261209");
    expect(out).toContain("SUMMARY:Montage: Muster\\, 12 kWp");
    expect(out).toContain("LOCATION:Hauptstraße 1\\; Wien");
    // round-trips through our own parser
    expect(busy(out)).toEqual(["2026-12-07", "2026-12-08"]);
  });

  it("groups working days into consecutive runs", () => {
    expect(
      consecutiveRuns(["2026-12-07", "2026-12-04", "2026-12-08", "2026-12-10"])
    ).toEqual([
      ["2026-12-04", "2026-12-04"],
      ["2026-12-07", "2026-12-08"],
      ["2026-12-10", "2026-12-10"],
    ]);
  });
});
