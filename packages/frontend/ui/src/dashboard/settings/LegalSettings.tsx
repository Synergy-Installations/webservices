"use client";

import { useState } from "react";
import {
  useAcceptLegalTextsMutation,
  useGetLegalPageQuery,
} from "@com.synergy/frontend-backend-dashboard/api/legal";
import { LEGAL_KINDS } from "@com.synergy/frontend-backend-dashboard/companies/legal";
import type { LegalPage } from "@com.synergy/frontend-backend-dashboard/companies/legalStore";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { dayText } from "../billing/texts";
import { LegalLinks } from "../companies/LegalLinks";
import { ActionButton, CheckField, ProblemText } from "../offers/fields";
import { Card } from "../shared/page/Card";
import { buttonClasses, linkClasses } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { StatusBadge } from "../shared/page/StatusBadge";
import { SettingsLoading } from "./SettingsLoading";
import { settingsProblem } from "./settingsProblem";
import { inParts } from "../shared/language/inParts";
import { useT } from "../shared/language/useT";

/** „Rechtliches“: what counts between the company and the operator. */
export const LegalSettings = () => {
  const t = useT();
  const query = useGetLegalPageQuery();
  const data = query.data?.data;
  if (!data) return <SettingsLoading query={query} />;
  const { texts, before } = data;
  if (!texts.length && !before.length) {
    return <EmptyState title={t("Hier ist noch nichts hinterlegt.")} />;
  }
  const open = texts.filter(
    ({ kind, consent }) => LEGAL_KINDS[kind].mustAccept && !consent
  );
  return (
    <div className="flex flex-col gap-4">
      {open.length > 0 && <Accept texts={open} />}
      <Card title={t("Das gilt jetzt")}>
        <ul className="divide-y divide-gray-100">
          {texts.map((text) => (
            <li key={text.id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-gray-900">
                    {t(LEGAL_KINDS[text.kind].title)}
                  </p>
                  <p className="text-sm text-gray-600">
                    {t(`${text.label}, gilt ab ${formatDay(text.validFrom)}`)}
                  </p>
                </div>
                <a
                  href={text.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClasses("secondary")}
                >
                  {t("Lesen")}
                  <span className="sr-only">
                    : {t(LEGAL_KINDS[text.kind].name)}
                  </span>
                </a>
              </div>
              {text.consent ? (
                <p className="mt-2 text-sm text-gray-600">
                  <StatusBadge tone="success">{t("Zugestimmt")}</StatusBadge>{" "}
                  <span className="break-words">
                    {t(
                      `am ${dayText(text.consent.at)}${text.consent.by ? ` von ${text.consent.by}` : ""}`
                    )}
                  </span>
                </p>
              ) : (
                LEGAL_KINDS[text.kind].mustAccept && (
                  <p className="mt-2">
                    <StatusBadge tone="warning">{t("Noch offen")}</StatusBadge>
                  </p>
                )
              )}
            </li>
          ))}
        </ul>
      </Card>
      {before.length > 0 && (
        <Card title={t("Früher zugestimmt")}>
          <ul className="divide-y divide-gray-100 text-sm">
            {before.map((entry) => (
              <li key={entry.textId} className="py-2 first:pt-0 last:pb-0">
                <a
                  href={entry.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={linkClasses}
                >
                  {t(LEGAL_KINDS[entry.kind].name)}, {entry.label}
                </a>
                <span className="block break-words text-gray-600">
                  {t(
                    `am ${dayText(entry.at)}${entry.by ? ` von ${entry.by}` : ""}`
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
};

const Accept = ({ texts }: { texts: LegalPage["texts"] }) => {
  const t = useT();
  const [accept, { isLoading }] = useAcceptLegalTextsMutation();
  const [isRead, setIsRead] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async () => {
    if (!isRead) {
      setProblem("Bitte setzen Sie zuerst das Häkchen.");
      return;
    }
    setProblem(null);
    const result = await accept(texts.map(({ id }) => id));
    if ("error" in result) {
      setProblem(
        settingsProblem(
          result.error,
          "Das hat nicht geklappt. Bitte gleich noch einmal versuchen."
        ).message
      );
    }
  };

  return (
    <Card title={t("Bitte ansehen und zustimmen")} highlight>
      {texts.some(({ changes }) => changes) && (
        <ul className="!mb-3 ml-5 max-w-prose list-disc space-y-1 text-sm text-gray-900">
          {texts.map(
            ({ id, kind, changes }) =>
              changes && (
                <li key={id}>
                  {t(LEGAL_KINDS[kind].name)}: {changes}
                </li>
              )
          )}
        </ul>
      )}
      <CheckField
        checked={isRead}
        onChange={setIsRead}
        label={
          <>
            {inParts(
              t("Ich habe <1></1> gelesen und stimme für meine Firma zu."),
              () => (
                <LegalLinks
                  links={texts.map((text) => ({
                    ...text,
                    name: LEGAL_KINDS[text.kind].name,
                  }))}
                />
              )
            )}
          </>
        }
      />
      <ProblemText className="mb-2">{t(problem)}</ProblemText>
      <ActionButton variant="primary" isBusy={isLoading} onClick={submit}>
        {t("Zustimmen")}
      </ActionButton>
    </Card>
  );
};

export default LegalSettings;
