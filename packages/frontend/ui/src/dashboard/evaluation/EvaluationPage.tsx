"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { useGetEvaluationQuery } from "@com.synergy/frontend-backend-dashboard/api/evaluation";
import {
  EVALUATION_RANGES,
  type EvaluationRangeKey,
  parseRange,
  rangeOf,
} from "@com.synergy/frontend-backend-dashboard/closing/evaluation";
import {
  comparedRange,
  EVALUATION_COMPARISONS,
  type EvaluationComparison,
} from "@com.synergy/frontend-backend-dashboard/closing/evaluationCompare";
import { evaluationCsv } from "@com.synergy/frontend-backend-dashboard/closing/evaluationCsv";
import type {
  EvaluationRange,
  EvaluationRow,
  EvaluationSection,
} from "@com.synergy/frontend-backend-dashboard/closing/evaluationRows";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import {
  ActionButton,
  ProblemText,
  QueryState,
  SelectField,
  TextField,
} from "../offers/fields";
import { FeatureGate } from "../platform/FeatureGate";
import { Card } from "../shared/page/Card";
import { saveBlob } from "../shared/files/useDownload";
import { linkClasses } from "../shared/page/classes";
import { PageShell } from "../shared/page/PageShell";
import { useT } from "../shared/language/useT";

const EMPTY: Record<EvaluationSection["key"], string> = {
  steps: "Keine offene Anfrage.",
  duration: "Noch nichts abgeschlossen.",
  stepDays: "In diesem Zeitraum hat keine Anfrage den Schritt gewechselt.",
  hours: "In diesem Zeitraum hat niemand Arbeitszeit eingetragen.",
  quota: "In diesem Zeitraum wurde kein Angebot freigegeben.",
  revenue: "In diesem Zeitraum gibt es keine Angebote und Rechnungen.",
  jobs: "In diesem Zeitraum gibt es keine Rechnungen an andere Firmen.",
  teams: "Es gibt noch keine Teams.",
  sources: "In diesem Zeitraum kam keine Anfrage.",
  serviceCount: "In diesem Zeitraum kam keine Anfrage.",
  serviceRevenue: "In diesem Zeitraum wurde kein Angebot zugesagt.",
  serviceQuota: "In diesem Zeitraum wurde kein Angebot freigegeben.",
  serviceDuration: "Noch nichts abgeschlossen.",
  serviceSize: "In diesem Zeitraum wurde kein Angebot zugesagt.",
};

/** Their rows are named after steps, teams and Leistungen, all others by us. */
const NAMED_BY_OTHERS: EvaluationSection["key"][] = [
  "stepDays",
  "teams",
  "hours",
  "serviceCount",
  "serviceRevenue",
  "serviceQuota",
  "serviceDuration",
  "serviceSize",
];

const Row = ({
  row,
  section,
}: {
  row: EvaluationRow;
  section: EvaluationSection["key"];
}) => {
  const t = useT();
  const label =
    NAMED_BY_OTHERS.includes(section) && row.key !== "none"
      ? row.label
      : t(row.label);
  const [isOpen, setIsOpen] = useState(false);
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="min-w-0 break-words font-medium text-gray-900">
          {label}
        </span>
        <span className="text-lg font-semibold text-gray-900">
          {t(row.value)}
        </span>
      </div>
      {/* Says nothing the number does not say. kWp and Stück have no common
          scale. */}
      {row.unit !== "measure" && (
        <div aria-hidden="true" className="mt-1 h-2 rounded-full bg-gray-100">
          <div
            className="h-2 rounded-full bg-synergy-light-blue"
            style={{ width: `${Math.round(row.share * 100)}%` }}
          />
        </div>
      )}
      <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-x-4 text-sm text-gray-600">
        <span>
          {t(row.detail)}
          {row.before && (
            <span className="block">
              {t(
                `Davor: ${row.before.value}${row.before.change ? ` (${row.before.change})` : ""}`
              )}
            </span>
          )}
        </span>
        {row.items.length > 0 && (
          <ActionButton
            variant="flush"
            // On a wide screen it stands at the right edge instead.
            className="-mr-4"
            onClick={() => setIsOpen(!isOpen)}
          >
            {t(
              isOpen
                ? "Zuklappen"
                : row.items[0].href
                  ? "Aufträge zeigen"
                  : "Anfragen zeigen"
            )}
            <span className="sr-only">: {label}</span>
          </ActionButton>
        )}
      </div>
      {isOpen && (
        <ul className="divide-y divide-gray-100 rounded-lg bg-gray-50 !px-3">
          {row.items.map((entry) => (
            <li
              key={entry.submitId}
              className="flex min-h-[44px] flex-wrap items-center justify-between gap-x-4 py-2 text-sm"
            >
              <Link
                href={entry.href ?? `/dashboard/submits/${entry.submitId}`}
                className={`min-w-0 break-words ${linkClasses}`}
              >
                {entry.title}
              </Link>
              <span className="text-gray-600">{t(entry.detail)}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
};

const Section = ({ section }: { section: EvaluationSection }) => {
  const t = useT();
  return (
    <Card title={t(section.title)}>
      {section.rows.length ? (
        <ul className="divide-y divide-gray-100">
          {section.rows.map((row) => (
            <Row key={row.key} row={row} section={section.key} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-gray-600">{t(EMPTY[section.key])}</p>
      )}
      <details className="mt-1 text-sm text-gray-600">
        <summary className="flex min-h-[44px] cursor-pointer items-center">
          {t("So gezählt")}
        </summary>
        <p>{t(section.counted)}</p>
      </details>
    </Card>
  );
};

const Evaluation = () => {
  const t = useT();
  const today = todayInVienna();
  const [key, setKey] = useState<EvaluationRangeKey>("year");
  const [own, setOwn] = useState<EvaluationRange>(() => rangeOf("year", today));
  const chosen = key === "own" ? own : rangeOf(key, today);
  const [compare, setCompare] = useState<EvaluationComparison>("none");
  const [service, setService] = useState("");
  const range = parseRange(chosen.from, chosen.to);
  const isValid = "value" in range;
  const query = useGetEvaluationQuery(
    { ...chosen, compare, ...(service ? { service } : {}) },
    { skip: !isValid }
  );
  const compared = isValid ? comparedRange(chosen, compare) : null;
  // The numbers of the time before stay until the new ones are there.
  const sections = query.data?.data;
  const services = query.data?.services;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SelectField
          label={t("Zeitraum")}
          options={t.all(EVALUATION_RANGES)}
          value={key}
          onChange={(next) => {
            if (next === "own") setOwn(chosen);
            setKey(next as EvaluationRangeKey);
          }}
        />
        {key === "own" && (
          <>
            <TextField
              label={t("Von")}
              type="date"
              value={own.from}
              onChange={(from) => setOwn({ ...own, from })}
            />
            <TextField
              label={t("Bis")}
              type="date"
              value={own.to}
              onChange={(to) => setOwn({ ...own, to })}
            />
          </>
        )}
        <SelectField
          label={t("Vergleichen mit")}
          options={t.all(EVALUATION_COMPARISONS)}
          value={compare}
          onChange={(next) => setCompare(next as EvaluationComparison)}
        />
        {(services || service) && (
          <SelectField
            label={t("Leistung", "Angebot")}
            empty={t("Alle Leistungen")}
            options={Object.fromEntries(
              (services ?? []).map(({ key: one, name }) => [one, name])
            )}
            value={service}
            onChange={setService}
          />
        )}
      </div>
      {isValid ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="text-sm text-gray-600" role="status">
            {t(
              `${formatDay(chosen.from)} bis ${formatDay(chosen.to)}${compared ? `, davor ${formatDay(compared.from)} bis ${formatDay(compared.to)}` : ""}${query.isFetching && sections ? " – wird geladen …" : ""}`
            )}
          </p>
          {sections && !query.isError && (
            <ActionButton
              icon={Download}
              variant="secondary"
              // Else the numbers would be of the time chosen before.
              disabled={query.isFetching}
              onClick={() =>
                saveBlob(
                  new Blob([evaluationCsv(sections, chosen, compared)], {
                    type: "text/csv;charset=utf-8",
                  }),
                  t(`Auswertung ${chosen.from} bis ${chosen.to}.csv`)
                )
              }
            >
              {t("Für Excel speichern")}
            </ActionButton>
          )}
        </div>
      ) : (
        <ProblemText>{t(range.error)}</ProblemText>
      )}
      {sections && !query.isError ? (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {sections.map((section) => (
            <Section key={section.key} section={section} />
          ))}
        </div>
      ) : (
        isValid && (
          <QueryState
            query={query}
            failed={t("Die Zahlen konnten nicht geladen werden.")}
          />
        )
      )}
    </div>
  );
};

/** „Auswertung“: how the projects are going, in numbers. */
export const EvaluationPage = () => {
  const t = useT();
  return (
    <PageShell title={t("Auswertung")}>
      <FeatureGate
        feature="evaluation"
        allowed={(access) => access.canManageOffers}
      >
        <Evaluation />
      </FeatureGate>
    </PageShell>
  );
};

export default EvaluationPage;
