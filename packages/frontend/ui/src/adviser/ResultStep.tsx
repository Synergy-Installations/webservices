"use client";

import { ExternalLink } from "lucide-react";
import { useMemo } from "react";
import type { FundingInfo } from "@com.synergy/frontend-backend-dashboard/adviser/funding";
import type {
  AdviserCase,
  QuestionKey,
} from "@com.synergy/frontend-backend-dashboard/adviser/questions";
import {
  type AdviserRates,
  estimateFor,
} from "@com.synergy/frontend-backend-dashboard/adviser/result";
import {
  basisText,
  rangeText,
  savingText,
  sourceText,
  understoodRows,
} from "@com.synergy/frontend-backend-dashboard/adviser/summary";
import type { Basis } from "@com.synergy/frontend-backend-dashboard/adviser/values";
import { textButton } from "../pvConfigurator/fields";
import { useAdviserFormats, useAdviserTexts } from "./texts";

const linkClass =
  "inline-flex items-baseline gap-1 break-words underline decoration-synergy-light-blue decoration-2 underline-offset-2 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-synergy-light-blue/40";

/** Assumption, source and date behind a number: always one tap away. */
const Bases = ({ bases, open }: { bases: Basis[]; open: boolean }) => {
  const t = useAdviserTexts();
  const f = useAdviserFormats();
  if (!bases.length) return null;
  const list = (
    <ul className="mt-2 space-y-2 text-sm text-synergy-dark-grey">
      {bases.map((basis) => (
        <li
          key={basis.key}
          className="border-l-2 border-synergy-light-blue pl-3"
        >
          {basisText(basis, t, f)}{" "}
          <span className="block text-synergy-dark-grey/75">
            {basis.url ? (
              <a
                href={basis.url}
                target="_blank"
                rel="noopener noreferrer"
                className={linkClass}
              >
                <span className="min-w-0">{sourceText(basis, t, f)}</span>
                <ExternalLink
                  aria-hidden="true"
                  className="h-3 w-3 shrink-0 self-center"
                />
              </a>
            ) : (
              sourceText(basis, t, f)
            )}
          </span>
        </li>
      ))}
    </ul>
  );
  if (open) return list;
  return (
    <details className="mt-2">
      <summary className="cursor-pointer rounded py-1 text-sm font-bold text-synergy-dark-grey focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-synergy-light-blue/40">
        {t("result.basis")}
      </summary>
      {list}
    </details>
  );
};

const Heading = ({ children }: { children: string }) => (
  <h3 className="mt-10 text-xl font-black text-synergy-dark-grey">
    {children}
  </h3>
);

/** Released funding for this product; the office keeps the list. */
const Funding = ({ entries }: { entries: FundingInfo[] }) => {
  const t = useAdviserTexts();
  const f = useAdviserFormats();
  return (
    <>
      <Heading>{t("funding.title")}</Heading>
      <ul className="mt-3 space-y-3">
        {entries.map((entry) => (
          <li
            key={entry.id}
            className="rounded-2xl border-2 border-synergy-light-grey p-4 text-synergy-dark-grey"
          >
            <p className="font-black">{entry.measure}</p>
            <p className="mt-1">
              {entry.agency}: {entry.amount}
            </p>
            <p className="mt-1 text-sm">
              <span className="font-bold">{t("funding.audience")}:</span>{" "}
              {entry.audience}
            </p>
            <p className="mt-1 text-sm">
              {entry.validUntil
                ? t("funding.until", { day: f.day(entry.validUntil) })
                : t("funding.noDeadline")}
            </p>
            {entry.requirements && (
              <p className="mt-1 text-sm">
                <span className="font-bold">{t("funding.requirements")}:</span>{" "}
                {entry.requirements}
              </p>
            )}
            {entry.combinable && (
              <p className="mt-1 text-sm">
                <span className="font-bold">{t("funding.combinable")}:</span>{" "}
                {entry.combinable}
              </p>
            )}
            <p className="mt-2 text-sm text-synergy-dark-grey/75">
              {t("funding.note", { day: f.day(entry.asOf) })}{" "}
              <a
                href={entry.link}
                target="_blank"
                rel="noopener noreferrer"
                className={linkClass}
              >
                {t("funding.link")}
              </a>
            </p>
          </li>
        ))}
      </ul>
    </>
  );
};

/** The estimate, before anybody has to say who they are. */
export const ResultStep = ({
  finished,
  rates,
  funding,
  details,
  onChangeAnswer,
}: {
  finished: AdviserCase;
  rates: AdviserRates;
  funding: FundingInfo[];
  details: boolean;
  /** Back to one question, or to the start for the building. */
  onChangeAnswer: (key: QuestionKey | "start") => void;
}) => {
  const t = useAdviserTexts();
  const f = useAdviserFormats();
  const estimate = useMemo(
    () => estimateFor(finished, rates),
    [finished, rates]
  );
  const rows = understoodRows(finished, t, f);
  const fitting = funding.filter(({ products }) =>
    products.includes(finished.product)
  );

  return (
    <div className="mt-6">
      {"reason" in estimate ? (
        <div className="rounded-2xl bg-synergy-light-blue/10 p-5 text-synergy-dark-grey">
          <p className="text-xl font-black">{t("result.togetherTitle")}</p>
          <p className="mt-2">{t(`together.${estimate.reason}`)}</p>
        </div>
      ) : (
        <>
          <p className="rounded-2xl bg-synergy-dark-grey p-5 text-xl font-black text-white">
            {t(`verdict.${finished.product}.${estimate.verdict}`)}
          </p>
          {estimate.figures.length > 0 && (
            <ul className="mt-4 grid gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))]">
              {estimate.figures.map((figure) => (
                <li
                  key={figure.key}
                  className="min-w-0 rounded-2xl border-2 border-synergy-light-grey p-4"
                >
                  <p className="font-bold text-synergy-dark-grey">
                    {t(`figures.${figure.key}.title`)}
                  </p>
                  <p className="mt-1 text-xl font-black text-synergy-dark-grey sm:text-2xl">
                    {rangeText(figure, t, f)}
                  </p>
                  {details && (
                    <p className="mt-1 text-sm text-synergy-dark-grey/75">
                      {t(`figures.${figure.key}.text`)}
                    </p>
                  )}
                  <Bases bases={figure.bases} open={details} />
                </li>
              ))}
            </ul>
          )}

          {estimate.measures.length > 0 && (
            <>
              <Heading>{t("measures.title")}</Heading>
              <ol className="mt-3 space-y-3">
                {estimate.measures.map((measure, index) => (
                  <li
                    key={measure.key}
                    className="flex gap-3 text-synergy-dark-grey"
                  >
                    <span
                      aria-hidden="true"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-synergy-light-blue text-sm font-black text-white"
                    >
                      {index + 1}
                    </span>
                    <span className="min-w-0 pt-1">
                      <span className="font-bold">
                        {t(`measures.${measure.key}.title`)}
                      </span>
                      {measure.saving && (
                        <span className="block">
                          {savingText(measure, t, f)}
                        </span>
                      )}
                      {details && (
                        <span className="block text-sm text-synergy-dark-grey/75">
                          {t(`measures.${measure.key}.text`)}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ol>
            </>
          )}

          {estimate.hints.length > 0 && (
            <>
              <Heading>{t("result.goodToKnow")}</Heading>
              <ul className="mt-3 ml-5 list-disc space-y-2 text-synergy-dark-grey marker:text-synergy-light-blue">
                {estimate.hints.map(({ key }) => (
                  <li key={key}>{t(`hints.${key}`)}</li>
                ))}
              </ul>
            </>
          )}
          <Bases bases={estimate.bases} open={details} />
        </>
      )}

      {fitting.length > 0 && <Funding entries={fitting} />}

      <Heading>{t("result.understood")}</Heading>
      <dl className="mt-2 divide-y divide-synergy-light-grey text-synergy-dark-grey">
        {rows.map((row) => (
          <div
            key={row.key}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-3"
          >
            <dt className="text-sm text-synergy-dark-grey/75">{row.label}</dt>
            <dd className="col-start-1 font-bold">
              {row.value}
              {row.assumed && (
                <span className="ml-2 inline-block rounded-full bg-synergy-light-blue/15 px-2 py-0.5 text-xs font-bold">
                  {t("result.assumed")}
                </span>
              )}
            </dd>
            <dd className="col-start-2 row-span-2 row-start-1">
              <button
                type="button"
                className={`${textButton} min-h-11`}
                aria-label={t("result.changeLabel", { question: row.label })}
                onClick={() =>
                  onChangeAnswer(
                    row.key === "building" ? "start" : (row.key as QuestionKey)
                  )
                }
              >
                {t("result.change")}
              </button>
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-10 rounded-2xl bg-synergy-light-grey/40 p-5 text-synergy-dark-grey">
        <h3 className="text-xl font-black">{t("result.next")}</h3>
        <p className="mt-1">{t("result.nextText")}</p>
        {!("reason" in estimate) && (
          <p className="mt-2 text-sm">{t("result.noGuarantee")}</p>
        )}
      </div>
    </div>
  );
};
