"use client";

import type {
  Calculation,
  MissingValue,
} from "@com.synergy/frontend-backend-dashboard/offers/calculation";
import {
  FOR_ALL_SERVICES,
  isInPart,
  lineName,
  lineNet,
  Margin,
  OfferLine,
  ServicePart,
  serviceParts,
} from "@com.synergy/frontend-backend-dashboard/offers/lines";
import type { PriceCheckResult } from "@com.synergy/frontend-backend-dashboard/offers/priceCheck";
import {
  formatCents,
  Tax,
  Totals,
} from "@com.synergy/frontend-backend-dashboard/platform/money";
import type { SubmitService } from "@com.synergy/frontend-backend-dashboard/services/ofProject";
import type { Translate } from "@com.synergy/frontend-backend-dashboard/language/translate";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { DetailList } from "../shared/page/DetailList";
import { StatusBadge, StatusTone } from "../shared/page/StatusBadge";
import { linkClasses } from "../shared/page/classes";
import { Hint } from "./fields";
import { useT } from "../shared/language/useT";

const decimal = (value: number) => String(value).replace(".", ",");

export const TotalsList = ({ totals, tax }: { totals: Totals; tax: Tax }) => {
  const t = useT();
  return (
    <dl className="ml-auto grid w-full max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm text-gray-900">
      <dt>{t("Netto")}</dt>
      <dd className="text-right">{formatCents(totals.netCents)}</dd>
      <dt>{t(`Umsatzsteuer ${tax.rate} %`)}</dt>
      <dd className="text-right">{formatCents(totals.taxCents)}</dd>
      <dt className="border-t border-gray-200 pt-1 text-base font-semibold">
        {t("Gesamt")}
      </dt>
      <dd className="border-t border-gray-200 pt-1 text-right text-base font-semibold">
        {formatCents(totals.grossCents)}
      </dd>
    </dl>
  );
};

export const MarginText = ({ margin }: { margin: Margin }) => {
  const t = useT();
  return (
    <p className="text-sm text-gray-900">
      <span className="font-semibold">{t("Deckungsbeitrag:")}</span>{" "}
      {formatCents(margin.cents)}
      {margin.percent !== null && ` (${decimal(margin.percent)} %)`}
      {margin.unknownLines > 0 && (
        <span className="block text-gray-600">
          {t(
            margin.unknownLines === 1
              ? "Eine Zeile ohne Einkaufspreis ist nicht mitgerechnet."
              : `${margin.unknownLines} Zeilen ohne Einkaufspreis sind nicht mitgerechnet.`
          )}
        </span>
      )}
    </p>
  );
};

const LIGHTS: Record<string, { tone: StatusTone; label: string }> = {
  good: { tone: "success", label: "Reicht" },
  tight: { tone: "warning", label: "Knapp" },
  bad: { tone: "warning", label: "Reicht nicht" },
};

/** „Reicht der Preis?“ in words. */
export const PriceCheckText = ({ result }: { result: PriceCheckResult }) => {
  const t = useT();
  if (!result.check) {
    return (
      <p className="text-sm text-gray-600">
        <span className="font-semibold text-gray-900">
          {t("Reicht der Preis?")}
        </span>{" "}
        {t(
          `Dafür fehlt noch: ${result.missing.map((words) => t(words)).join(", ")}.`
        )}
      </p>
    );
  }
  const { check } = result;
  const { tone, label } = LIGHTS[check.light];
  return (
    <div className="text-sm text-gray-900">
      <p className="mb-1 flex flex-wrap items-center gap-2">
        <span className="font-semibold">{t("Reicht der Preis?")}</span>
        <StatusBadge tone={tone}>{t(label)}</StatusBadge>
      </p>
      <p>{t(check.words)}</p>
      <details className="mt-1">
        <summary className="cursor-pointer py-2 font-medium text-cyan-700">
          {t("Wie gerechnet wird")}
        </summary>
        <DetailList
          rows={[
            { label: t("Eigene Stunden"), value: formatCents(check.ownCents) },
            { label: t("Fahrt"), value: formatCents(check.drivingCents) },
            {
              label: t("Montagepartner und andere"),
              value: formatCents(check.externalCents),
            },
            { label: t("Kosten"), value: formatCents(check.costCents) },
            {
              label: t("Mindestpreis mit Aufschlag"),
              value:
                formatCents(check.minimumCents) +
                t(
                  check.minimumPerKwp === null
                    ? ""
                    : ` (${formatCents(check.minimumPerKwp)} je kWp)`
                ),
            },
            {
              label: t("Arbeit im Angebot"),
              value:
                formatCents(check.workCents) +
                t(
                  check.workPerKwp === null
                    ? ""
                    : ` (${formatCents(check.workPerKwp)} je kWp)`
                ),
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
  const t = useT();
  if (!missing.length) return null;
  return (
    <Hint title={t("Das fehlt noch")}>
      <ul className="ml-5 list-disc">
        {missing.map(({ what }) => (
          <li key={what}>{t(what)}</li>
        ))}
      </ul>
      {missing.some(({ where }) => where !== "input") && (
        <p className="mt-2">
          {t("Preise und Aufschläge stehen unter")}{" "}
          <Link
            href="/dashboard/partner"
            target="_blank"
            className={linkClasses}
          >
            {t("Partner & Preise")}
          </Link>
          .
        </p>
      )}
    </Hint>
  );
};

const LineSums = ({ lines }: { lines: readonly OfferLine[] }) => {
  const t = useT();
  return (
    <ul className="divide-y divide-gray-100 text-sm">
      {lines.map((line) => {
        const net = lineNet(line);
        return (
          <li key={line.id} className="flex justify-between gap-3 py-1.5">
            <span className="min-w-0 break-words text-gray-900">
              {lineName(line)}
            </span>
            <span className="shrink-0 text-gray-900">
              {net === null ? (
                <span className="font-medium text-amber-900">
                  {t("Preis fehlt")}
                </span>
              ) : (
                formatCents(net)
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
};

/** „Für alle Leistungen“ is ours, the other names are the company's. */
export const serviceName = (
  { key, name }: Pick<ServicePart, "key" | "name">,
  t: Translate
): string => (key ? name : t(FOR_ALL_SERVICES));

/** A service in an offer with several, and what it comes to. */
export const PartHeading = ({ part }: { part: ServicePart }) => {
  const t = useT();
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-gray-300 pb-1 font-semibold text-gray-900">
      <h3 className="min-w-0 break-words">{serviceName(part, t)}</h3>
      <span className="shrink-0">{formatCents(part.netCents)}</span>
    </div>
  );
};

export const CalculationResult = ({
  calculation,
  tax,
  services,
}: {
  calculation: Calculation;
  tax: Tax;
  services: readonly SubmitService[];
}) => {
  const t = useT();
  const { lines, missing, notes, totals, margin, priceCheck } = calculation;
  const parts = serviceParts(lines, services);
  return (
    <div className="flex flex-col gap-4">
      {parts.length ? (
        parts.map((part) => (
          <section key={part.key} aria-label={serviceName(part, t)}>
            <PartHeading part={part} />
            <LineSums
              lines={lines.filter((line) => isInPart(line, part, services))}
            />
          </section>
        ))
      ) : lines.length ? (
        <LineSums lines={lines} />
      ) : (
        <p className="text-sm text-gray-600">
          {t("Wählen Sie, was angeboten wird. Der Preis erscheint hier.")}
        </p>
      )}
      {lines.length > 0 && <TotalsList totals={totals} tax={tax} />}
      <MissingList missing={missing} />
      {notes.length > 0 && (
        <ul className="ml-5 list-disc text-sm text-gray-600">
          {notes.map((note) => (
            <li key={note}>{t(note)}</li>
          ))}
        </ul>
      )}
      {lines.length > 0 && (
        <div className="flex flex-col gap-3 border-t border-gray-200 pt-3">
          <p className="text-sm font-semibold text-gray-600">
            {t("Nur für das Büro")}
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
