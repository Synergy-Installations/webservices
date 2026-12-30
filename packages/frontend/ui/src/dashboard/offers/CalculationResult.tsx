"use client";

import type {
  Calculation,
  MissingValue,
} from "@com.synergy/frontend-backend-dashboard/offers/calculation";
import {
  lineNet,
  Margin,
} from "@com.synergy/frontend-backend-dashboard/offers/lines";
import type { PriceCheckResult } from "@com.synergy/frontend-backend-dashboard/offers/priceCheck";
import {
  formatCents,
  Tax,
  Totals,
} from "@com.synergy/frontend-backend-dashboard/platform/money";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { DetailList } from "../shared/page/DetailList";
import { StatusBadge, StatusTone } from "../shared/page/StatusBadge";
import { linkClasses } from "../shared/page/classes";
import { Hint } from "./fields";

const decimal = (value: number) => String(value).replace(".", ",");

export const TotalsList = ({ totals, tax }: { totals: Totals; tax: Tax }) => (
  <dl className="ml-auto grid w-full max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm text-gray-900">
    <dt>Netto</dt>
    <dd className="text-right">{formatCents(totals.netCents)}</dd>
    <dt>Umsatzsteuer {tax.rate} %</dt>
    <dd className="text-right">{formatCents(totals.taxCents)}</dd>
    <dt className="border-t border-gray-200 pt-1 text-base font-semibold">
      Gesamt
    </dt>
    <dd className="border-t border-gray-200 pt-1 text-right text-base font-semibold">
      {formatCents(totals.grossCents)}
    </dd>
  </dl>
);

export const MarginText = ({ margin }: { margin: Margin }) => (
  <p className="text-sm text-gray-900">
    <span className="font-semibold">Deckungsbeitrag:</span>{" "}
    {formatCents(margin.cents)}
    {margin.percent !== null && ` (${decimal(margin.percent)} %)`}
    {margin.unknownLines > 0 && (
      <span className="block text-gray-600">
        {margin.unknownLines === 1
          ? "Eine Zeile ohne Einkaufspreis ist nicht mitgerechnet."
          : `${margin.unknownLines} Zeilen ohne Einkaufspreis sind nicht mitgerechnet.`}
      </span>
    )}
  </p>
);

const LIGHTS: Record<string, { tone: StatusTone; label: string }> = {
  good: { tone: "success", label: "Reicht" },
  tight: { tone: "warning", label: "Knapp" },
  bad: { tone: "warning", label: "Reicht nicht" },
};

/** „Reicht der Preis?“ in words. */
export const PriceCheckText = ({ result }: { result: PriceCheckResult }) => {
  if (!result.check) {
    return (
      <p className="text-sm text-gray-600">
        <span className="font-semibold text-gray-900">Reicht der Preis?</span>{" "}
        Dafür fehlt noch: {result.missing.join(", ")}.
      </p>
    );
  }
  const { check } = result;
  const { tone, label } = LIGHTS[check.light];
  return (
    <div className="text-sm text-gray-900">
      <p className="mb-1 flex flex-wrap items-center gap-2">
        <span className="font-semibold">Reicht der Preis?</span>
        <StatusBadge tone={tone}>{label}</StatusBadge>
      </p>
      <p>{check.words}</p>
      <details className="mt-1">
        <summary className="cursor-pointer py-2 font-medium text-cyan-700">
          Wie gerechnet wird
        </summary>
        <DetailList
          rows={[
            { label: "Eigene Stunden", value: formatCents(check.ownCents) },
            { label: "Fahrt", value: formatCents(check.drivingCents) },
            {
              label: "Montagepartner und andere",
              value: formatCents(check.externalCents),
            },
            { label: "Kosten", value: formatCents(check.costCents) },
            {
              label: "Mindestpreis mit Aufschlag",
              value:
                formatCents(check.minimumCents) +
                (check.minimumPerKwp === null
                  ? ""
                  : ` (${formatCents(check.minimumPerKwp)} je kWp)`),
            },
            {
              label: "Arbeit im Angebot",
              value:
                formatCents(check.workCents) +
                (check.workPerKwp === null
                  ? ""
                  : ` (${formatCents(check.workPerKwp)} je kWp)`),
            },
          ]}
        />
      </details>
    </div>
  );
};

/** What the calculation could not find, and where to enter it. */
export const MissingList = ({
  missing,
}: {
  missing: readonly MissingValue[];
}) => {
  if (!missing.length) return null;
  return (
    <Hint title="Das fehlt noch">
      <ul className="list-disc pl-5">
        {missing.map(({ what }) => (
          <li key={what}>{what}</li>
        ))}
      </ul>
      {missing.some(({ where }) => where !== "input") && (
        <p className="mt-2">
          Preise und Aufschläge stehen unter{" "}
          <Link
            href="/dashboard/partner"
            target="_blank"
            className={linkClasses}
          >
            Partner & Preise
          </Link>
          .
        </p>
      )}
    </Hint>
  );
};

export const CalculationResult = ({
  calculation,
  tax,
}: {
  calculation: Calculation;
  tax: Tax;
}) => {
  const { lines, missing, notes, totals, margin, priceCheck } = calculation;
  return (
    <div className="flex flex-col gap-4">
      {lines.length ? (
        <ul className="divide-y divide-gray-100 text-sm">
          {lines.map((line) => {
            const net = lineNet(line);
            return (
              <li key={line.id} className="flex justify-between gap-3 py-1.5">
                <span className="min-w-0 break-words text-gray-900">
                  {line.type || line.description}
                </span>
                <span className="shrink-0 text-gray-900">
                  {net === null ? (
                    <span className="font-medium text-amber-900">
                      Preis fehlt
                    </span>
                  ) : (
                    formatCents(net)
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-gray-600">
          Wählen Sie, was angeboten wird. Der Preis erscheint hier.
        </p>
      )}
      {lines.length > 0 && <TotalsList totals={totals} tax={tax} />}
      <MissingList missing={missing} />
      {notes.length > 0 && (
        <ul className="list-disc pl-5 text-sm text-gray-600">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
      {lines.length > 0 && (
        <div className="flex flex-col gap-3 border-t border-gray-200 pt-3">
          <p className="text-sm font-semibold text-gray-600">
            Nur für das Büro
          </p>
          <MarginText margin={margin} />
          {/* Only material: there are no hours to check. */}
          {lines.some(({ group }) => group === "labour") && (
            <PriceCheckText result={priceCheck} />
          )}
        </div>
      )}
    </div>
  );
};

export default CalculationResult;
