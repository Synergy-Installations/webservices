"use client";

import { useEffect, useMemo, useState } from "react";

export interface CalendarSlot {
  startDate: string;
  endDate: string;
  workingDays: string[];
}

const TEXTS = {
  de: {
    weekdays: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"],
    months: [
      "Januar",
      "Februar",
      "März",
      "April",
      "Mai",
      "Juni",
      "Juli",
      "August",
      "September",
      "Oktober",
      "November",
      "Dezember",
    ],
    previous: "Vorheriger Monat",
    next: "Nächster Monat",
    start: "Montagebeginn",
    part: "Teil der Montagedauer",
    days: "Montagedauer",
    free: "verfügbar",
  },
  en: {
    weekdays: ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"],
    months: [
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December",
    ],
    previous: "Previous month",
    next: "Next month",
    start: "First day",
    part: "Part of the work",
    days: "Days of work",
    free: "available",
  },
} as const;

const ymd = (y: number, m: number, d: number) =>
  `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** "2026-12-03" → "03.12.2026" */
export function formatDateKey(key: string): string {
  const [y, m, d] = key.split("-");
  return y && m && d ? `${d}.${m}.${y}` : key;
}

/**
 * Month calendar of bookable Montage start days. Buildable days are tinted;
 * the chosen start day and every working day of that job are highlighted, so
 * the customer sees the full span (not just the start). Shared by the funnel
 * picker, the customer's dashboard booking and the admin planning.
 */
export function MontageSlotCalendar({
  slots,
  chosen,
  onPick,
  language = "de",
}: {
  slots: CalendarSlot[];
  chosen?: string | null;
  onPick: (slot: CalendarSlot) => void;
  /** Own questionnaires can be in English. */
  language?: keyof typeof TEXTS;
}) {
  const texts = TEXTS[language];
  const slotByStart = useMemo(() => {
    const map = new Map<string, CalendarSlot>();
    slots.forEach((s) => map.set(s.startDate, s));
    return map;
  }, [slots]);

  const [month, setMonth] = useState<{ y: number; m: number } | null>(null);

  // Jump to the chosen day's month, else the first bookable month.
  const anchor =
    (chosen && slotByStart.has(chosen) ? chosen : null) ?? slots[0]?.startDate;
  useEffect(() => {
    if (!anchor) return;
    const [y, m] = anchor.split("-").map(Number);
    setMonth((mo) => mo ?? { y, m: m - 1 });
  }, [anchor]);

  const chosenSlot = chosen ? slotByStart.get(chosen) : undefined;
  const chosenDays = useMemo(
    () => new Set(chosenSlot?.workingDays ?? []),
    [chosenSlot]
  );

  const grid = useMemo(() => {
    if (!month) return [];
    const first = new Date(month.y, month.m, 1);
    const lead = (first.getDay() + 6) % 7; // Mon=0
    const daysInMonth = new Date(month.y, month.m + 1, 0).getDate();
    const cells: (string | null)[] = [];
    for (let i = 0; i < lead; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(ymd(month.y, month.m, d));
    return cells;
  }, [month]);

  if (!month || slots.length === 0) return null;

  const shift = (delta: number) =>
    setMonth((mo) => {
      if (!mo) return mo;
      const m = mo.m + delta;
      return m < 0
        ? { y: mo.y - 1, m: 11 }
        : m > 11
          ? { y: mo.y + 1, m: 0 }
          : { y: mo.y, m };
    });

  return (
    <div>
      <div className="mx-auto max-w-sm rounded-xl border border-gray-200 p-4">
        <div className="mb-3 flex items-center justify-between">
          <button
            type="button"
            onClick={() => shift(-1)}
            className="rounded px-2 py-1 text-gray-500 hover:bg-gray-100"
            aria-label={texts.previous}
          >
            ‹
          </button>
          <span className="text-sm font-medium">
            {texts.months[month.m]} {month.y}
          </span>
          <button
            type="button"
            onClick={() => shift(1)}
            className="rounded px-2 py-1 text-gray-500 hover:bg-gray-100"
            aria-label={texts.next}
          >
            ›
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-xs text-gray-400">
          {texts.weekdays.map((w) => (
            <div key={w}>{w}</div>
          ))}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {grid.map((key, i) => {
            if (!key) return <div key={`e${i}`} />;
            const slot = slotByStart.get(key);
            const isStart = key === chosen;
            const inRange = chosenDays.has(key);
            const day = Number(key.split("-")[2]);
            return (
              <button
                key={key}
                type="button"
                disabled={!slot}
                onClick={() => slot && onPick(slot)}
                title={
                  inRange
                    ? isStart
                      ? texts.start
                      : texts.part
                    : undefined
                }
                className={`aspect-square rounded text-sm transition-colors ${
                  isStart
                    ? "bg-synergy-light-blue font-semibold text-white ring-2 ring-synergy-light-blue ring-offset-1"
                    : inRange
                      ? "bg-synergy-light-blue/60 font-medium text-white"
                      : slot
                        ? "bg-synergy-light-blue/10 text-gray-800 hover:bg-synergy-light-blue/25"
                        : "text-gray-300"
                }`}
              >
                {day}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mx-auto mt-2 flex max-w-sm items-center justify-center gap-4 text-xs text-gray-500">
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-3 w-3 rounded bg-synergy-light-blue ring-2 ring-synergy-light-blue ring-offset-1" />
          {texts.start}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-3 w-3 rounded bg-synergy-light-blue/60" />
          {texts.days}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-3 w-3 rounded bg-synergy-light-blue/10" />
          {texts.free}
        </span>
      </div>
    </div>
  );
}

export default MontageSlotCalendar;
