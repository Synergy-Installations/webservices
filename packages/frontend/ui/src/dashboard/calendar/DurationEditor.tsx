"use client";

import { useId } from "react";
import type { PlannedDuration } from "@com.synergy/frontend-backend-dashboard/bookingApi";
import {
  formatDays,
  MAX_FIXED_DAYS,
  WorkFactor,
} from "@com.synergy/frontend-backend-dashboard/scheduling/duration";
import { inputClasses } from "../shared/page/classes";
import { workingDaysLabel } from "./bookingTexts";
import { useT } from "../shared/language/useT";

/** What the office changed; undefined: as planned by the server. */
export interface DurationChoice {
  factors?: WorkFactor[];
  /** "": by the rules. */
  fixedDays?: number | "";
}

/** „Dauer: 3 Arbeitstage“, how it comes about, and what to change about it. */
export const DurationEditor = ({
  duration,
  onChange,
}: {
  duration: PlannedDuration;
  onChange: (choice: DurationChoice) => void;
}) => {
  const t = useT();
  const daysId = useId();
  const { options, factors, fixedDays } = duration;
  const current: DurationChoice = { factors, fixedDays: fixedDays ?? "" };
  return (
    <details className="mb-3 rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm">
      <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 text-gray-900">
        <span>
          {t("Dauer:")} <strong>{t(workingDaysLabel(duration.days))}</strong>
        </span>
        <span className="text-cyan-700 underline underline-offset-2">
          {t(options ? "Ansehen und ändern" : "Warum?")}
        </span>
      </summary>
      <ul className="ml-5 list-disc pb-3 text-gray-700">
        {duration.lines.map((line) => (
          <li key={line}>{t(line)}</li>
        ))}
      </ul>
      {options && (
        <div className="border-t border-gray-200 py-2">
          {options.map((option) => (
            <label
              key={option.factor}
              className="flex min-h-[44px] cursor-pointer items-center gap-3 text-gray-900"
            >
              <input
                type="checkbox"
                checked={factors.includes(option.factor)}
                disabled={fixedDays !== null}
                onChange={(event) =>
                  onChange({
                    ...current,
                    factors: event.target.checked
                      ? [...factors, option.factor]
                      : factors.filter((factor) => factor !== option.factor),
                  })
                }
                className="h-5 w-5 shrink-0 accent-cyan-700"
              />
              <span>
                {t(option.label)}{" "}
                <span className="text-gray-600">
                  (+ {t(formatDays(option.days))})
                </span>
              </span>
            </label>
          ))}
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <label htmlFor={daysId}>{t("Oder selbst festlegen")}</label>
            <input
              id={daysId}
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_FIXED_DAYS}
              value={fixedDays ?? ""}
              onChange={(event) => {
                const days = Number(event.target.value);
                onChange({
                  ...current,
                  fixedDays:
                    event.target.value &&
                    Number.isInteger(days) &&
                    days >= 1 &&
                    days <= MAX_FIXED_DAYS
                      ? days
                      : "",
                });
              }}
              className={`${inputClasses} !w-20 text-right`}
            />
            <span>{t("Arbeitstage")}</span>
          </div>
        </div>
      )}
    </details>
  );
};

export default DurationEditor;
