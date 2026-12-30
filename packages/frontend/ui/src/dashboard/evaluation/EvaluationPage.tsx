"use client";

import { useState } from "react";
import { useGetEvaluationQuery } from "@com.synergy/frontend-backend-dashboard/api/evaluation";
import {
  EVALUATION_RANGES,
  EvaluationRange,
  EvaluationRangeKey,
  EvaluationRow,
  EvaluationSection,
  parseRange,
  rangeOf,
} from "@com.synergy/frontend-backend-dashboard/closing/evaluation";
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
import { linkClasses } from "../shared/page/classes";
import { PageShell } from "../shared/page/PageShell";

const EMPTY: Record<EvaluationSection["key"], string> = {
  steps: "Keine offene Anfrage.",
  duration: "Noch nichts abgeschlossen.",
  quota: "In diesem Zeitraum wurde kein Angebot freigegeben.",
  revenue: "In diesem Zeitraum gibt es keine Angebote.",
  teams: "Es gibt noch keine Teams.",
  sources: "In diesem Zeitraum kam keine Anfrage.",
};

const Row = ({ row }: { row: EvaluationRow }) => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="min-w-0 break-words font-medium text-gray-900">
          {row.label}
        </span>
        <span className="text-lg font-semibold text-gray-900">{row.value}</span>
      </div>
      {/* Says nothing the number does not say. */}
      <div aria-hidden="true" className="mt-1 h-2 rounded-full bg-gray-100">
        <div
          className="h-2 rounded-full bg-synergy-light-blue"
          style={{ width: `${Math.round(row.share * 100)}%` }}
        />
      </div>
      <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-x-4 text-sm text-gray-600">
        <span>{row.detail}</span>
        {row.items.length > 0 && (
          <ActionButton variant="quiet" onClick={() => setIsOpen(!isOpen)}>
            {isOpen ? "Zuklappen" : "Anfragen zeigen"}
            <span className="sr-only">: {row.label}</span>
          </ActionButton>
        )}
      </div>
      {isOpen && (
        <ul className="divide-y divide-gray-100 rounded-lg bg-gray-50 px-3">
          {row.items.map((entry) => (
            <li
              key={entry.submitId}
              className="flex min-h-[44px] flex-wrap items-center justify-between gap-x-4 py-2 text-sm"
            >
              <Link
                href={`/dashboard/submits/${entry.submitId}`}
                className={`min-w-0 break-words ${linkClasses}`}
              >
                {entry.title}
              </Link>
              <span className="text-gray-600">{entry.detail}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
};

const Section = ({ section }: { section: EvaluationSection }) => (
  <Card title={section.title}>
    {section.rows.length ? (
      <ul className="divide-y divide-gray-100">
        {section.rows.map((row) => (
          <Row key={row.key} row={row} />
        ))}
      </ul>
    ) : (
      <p className="text-sm text-gray-600">{EMPTY[section.key]}</p>
    )}
    <details className="mt-1 text-sm text-gray-600">
      <summary className="flex min-h-[44px] cursor-pointer items-center">
        So gezählt
      </summary>
      <p>{section.counted}</p>
    </details>
  </Card>
);

const Evaluation = () => {
  const today = todayInVienna();
  const [key, setKey] = useState<EvaluationRangeKey>("year");
  const [own, setOwn] = useState<EvaluationRange>(() => rangeOf("year", today));
  const chosen = key === "own" ? own : rangeOf(key, today);
  const range = parseRange(chosen.from, chosen.to);
  const isValid = "value" in range;
  const query = useGetEvaluationQuery(chosen, { skip: !isValid });
  // The numbers of the time before stay until the new ones are there.
  const sections = query.data?.data;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField
          label="Zeitraum"
          options={EVALUATION_RANGES}
          value={key}
          onChange={(next) => {
            if (next === "own") setOwn(chosen);
            setKey(next as EvaluationRangeKey);
          }}
        />
        {key === "own" && (
          <>
            <TextField
              label="Von"
              type="date"
              value={own.from}
              onChange={(from) => setOwn({ ...own, from })}
            />
            <TextField
              label="Bis"
              type="date"
              value={own.to}
              onChange={(to) => setOwn({ ...own, to })}
            />
          </>
        )}
      </div>
      {isValid ? (
        <p className="text-sm text-gray-600" role="status">
          {formatDay(chosen.from)} bis {formatDay(chosen.to)}
          {query.isFetching && sections && " – wird geladen …"}
        </p>
      ) : (
        <ProblemText>{range.error}</ProblemText>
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
            failed="Die Zahlen konnten nicht geladen werden."
          />
        )
      )}
    </div>
  );
};

/** „Auswertung“: how the projects are going, in numbers. */
export const EvaluationPage = () => (
  <PageShell title="Auswertung">
    <FeatureGate
      feature="evaluation"
      allowed={(access) => access.canManageOffers}
    >
      <Evaluation />
    </FeatureGate>
  </PageShell>
);

export default EvaluationPage;
