"use client";

import { clsx } from "clsx";
import { useState } from "react";
import type { MonthResult } from "@com.synergy/frontend-backend-dashboard/pvEnergy";
import { textButton, usePvFormats, usePvTexts } from "./fields";

/**
 * Colours of the charts: turquoise for what the PV system does, dark grey for
 * what there is without it. Values stand next to the bars or in the table, so
 * that nobody depends on the colours.
 */
const WITH_PV = "bg-synergy-light-blue";
const WITHOUT_PV = "bg-synergy-dark-grey";

/** One share as a filled bar with its meaning. */
export const Meter = ({
  label,
  text,
  share,
}: {
  label: string;
  text: string;
  /** 0 to 1. */
  share: number;
}) => {
  const formats = usePvFormats();
  return (
    <div className="rounded-2xl border-2 border-synergy-light-grey p-4 sm:p-5">
      <p className="text-sm font-semibold text-synergy-dark-grey">{label}</p>
      <p className="mt-1 text-4xl font-black text-synergy-dark-grey">
        {formats.percent(share)}
      </p>
      <div
        aria-hidden="true"
        className="mt-3 h-3 overflow-hidden rounded-full bg-synergy-light-blue/20"
      >
        <div
          className={clsx("h-full rounded-full transition-all", WITH_PV)}
          style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }}
        />
      </div>
      <p className="mt-3 text-sm text-synergy-dark-grey/75">{text}</p>
    </div>
  );
};

/** A round number at or above the highest value, and the lines below it. */
function scaleFor(highest: number): { top: number; lines: number[] } {
  const rough = Math.max(1, highest) / 4;
  const power = Math.pow(10, Math.floor(Math.log10(rough)));
  const step =
    [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n >= rough) ??
    10 * power;
  const count = Math.ceil(highest / step) || 1;
  return {
    top: count * step,
    lines: Array.from({ length: count + 1 }, (_, i) => i * step),
  };
}

/** Yield and use side by side for each month, also as a table. */
export const MonthChart = ({ months }: { months: MonthResult[] }) => {
  const t = usePvTexts();
  const formats = usePvFormats();
  const [asTable, setAsTable] = useState(false);
  const [shown, setShown] = useState<number | null>(null);
  const { top, lines } = scaleFor(
    Math.max(
      ...months.flatMap(({ production, consumption }) => [
        production,
        consumption,
      ])
    )
  );
  const kwh = (value: number) =>
    t("units.kwh", { value: formats.number(value) });
  const series = [
    { key: "production", colour: WITH_PV },
    { key: "consumption", colour: WITHOUT_PV },
  ] as const;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold text-synergy-dark-grey">
          {series.map(({ key, colour }) => (
            <span key={key} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={clsx("h-3 w-3 rounded-sm", colour)}
              />
              {t(`months.${key}`)}
            </span>
          ))}
          <span className="font-normal text-synergy-dark-grey/75">
            {t("months.unit")}
          </span>
        </div>
        <button
          type="button"
          className={textButton}
          onClick={() => setAsTable(!asTable)}
        >
          {t(asTable ? "months.chart" : "months.table")}
        </button>
      </div>

      {asTable ? (
        <table className="mt-4 w-full text-sm text-synergy-dark-grey">
          <thead>
            <tr className="border-b-2 border-synergy-light-grey text-right">
              <th scope="col" className="py-2 text-left">
                {t("months.month")}
              </th>
              {series.map(({ key }) => (
                <th key={key} scope="col" className="py-2">
                  {t(`months.${key}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {months.map((month, index) => (
              <tr
                key={index}
                className="border-b border-synergy-light-grey text-right"
              >
                <th scope="row" className="py-1.5 text-left font-medium">
                  {formats.month(index)}
                </th>
                {series.map(({ key }) => (
                  <td key={key} className="py-1.5">
                    {kwh(month[key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="mt-5 flex gap-2">
          <div
            aria-hidden="true"
            className="relative h-56 w-10 shrink-0 text-right text-xs text-synergy-dark-grey/75"
          >
            {lines.map((line) => (
              <span
                key={line}
                className="absolute right-0 translate-y-1/2 tabular-nums"
                style={{ bottom: `${(line / top) * 100}%` }}
              >
                {formats.number(line)}
              </span>
            ))}
          </div>
          <div className="min-w-0 grow">
            <div className="relative h-56">
              {lines.map((line) => (
                <div
                  key={line}
                  aria-hidden="true"
                  className="absolute inset-x-0 border-t border-synergy-light-grey"
                  style={{ bottom: `${(line / top) * 100}%` }}
                />
              ))}
              <div className="absolute inset-0 grid grid-cols-[repeat(12,minmax(0,1fr))]">
                {months.map((month, index) => (
                  <div
                    key={index}
                    role="img"
                    tabIndex={0}
                    aria-label={`${formats.month(index)}: ${series
                      .map(
                        ({ key }) => `${t(`months.${key}`)} ${kwh(month[key])}`
                      )
                      .join(", ")}`}
                    onPointerEnter={() => setShown(index)}
                    onPointerLeave={() => setShown(null)}
                    onFocus={() => setShown(index)}
                    onBlur={() => setShown(null)}
                    className={clsx(
                      "relative flex items-end justify-center gap-0.5 rounded-t focus:outline-none focus-visible:ring-2 focus-visible:ring-synergy-light-blue",
                      shown === index && "bg-synergy-light-grey/40"
                    )}
                  >
                    {series.map(({ key, colour }) => (
                      <div
                        key={key}
                        className={clsx(
                          "w-[36%] max-w-[18px] rounded-t transition-all",
                          colour
                        )}
                        style={{ height: `${(month[key] / top) * 100}%` }}
                      />
                    ))}
                    {shown === index && (
                      <div
                        className={clsx(
                          "pointer-events-none absolute top-1 z-10 whitespace-nowrap rounded-xl border border-synergy-light-grey bg-white px-3 py-2 text-left text-sm text-synergy-dark-grey shadow-lg",
                          index < 6 ? "left-full ml-1" : "right-full mr-1"
                        )}
                      >
                        <p className="font-bold">{formats.month(index)}</p>
                        {series.map(({ key, colour }) => (
                          <p key={key} className="flex items-center gap-2">
                            <span
                              className={clsx("h-2.5 w-2.5 rounded-sm", colour)}
                            />
                            {t(`months.${key}`)}
                            <span className="ml-auto pl-3 font-bold tabular-nums">
                              {kwh(month[key])}
                            </span>
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
            <div
              aria-hidden="true"
              className="mt-1.5 grid grid-cols-[repeat(12,minmax(0,1fr))] text-center text-xs text-synergy-dark-grey/75"
            >
              {months.map((_, index) => (
                <span key={index}>
                  <span className="sm:hidden">
                    {formats.month(index).charAt(0)}
                  </span>
                  <span className="hidden sm:inline">
                    {formats.month(index, "short")}
                  </span>
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/** Power costs without and with the system for one span of time. */
export const CostBars = ({
  title,
  step,
  ...costs
}: {
  title: string;
  /** Rounds to so many euro: these are estimates, not a bill. */
  step: number;
  without: number;
  with: number;
}) => {
  const t = usePvTexts();
  const formats = usePvFormats();
  const without = Math.round(costs.without / step) * step;
  const withPv = Math.round(costs.with / step) * step;
  const highest = Math.max(without, withPv, 1);
  const bars = [
    { key: "without", value: without, colour: WITHOUT_PV },
    { key: "with", value: withPv, colour: WITH_PV },
  ] as const;
  return (
    <div className="rounded-2xl border-2 border-synergy-light-grey p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <p className="font-bold text-synergy-dark-grey">{title}</p>
        {without > withPv && (
          <p className="text-sm font-bold text-synergy-dark-grey">
            {t("costs.saved", { value: formats.euro(without - withPv) })}
          </p>
        )}
      </div>
      <dl className="mt-3 space-y-3">
        {bars.map(({ key, value, colour }) => (
          <div key={key}>
            <div className="flex items-baseline justify-between gap-3 text-sm text-synergy-dark-grey">
              <dt>{t(`costs.${key}`)}</dt>
              <dd className="font-bold tabular-nums">
                {value < 0
                  ? t("costs.credit", { value: formats.euro(-value) })
                  : formats.euro(value)}
              </dd>
            </div>
            <div aria-hidden="true" className="mt-1 h-4">
              <div
                className={clsx(
                  "h-full min-w-[2px] rounded-r transition-all",
                  colour
                )}
                style={{ width: `${(Math.max(0, value) / highest) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </dl>
    </div>
  );
};
