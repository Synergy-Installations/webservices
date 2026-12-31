"use client";

import { useState } from "react";
import { useSaveCompanySlugMutation } from "@com.synergy/frontend-backend-dashboard/api/companies";
import {
  FORMER_SLUG_DAYS,
  slugHost,
} from "@com.synergy/frontend-backend-dashboard/companies/addressRules";
import {
  COMPANY_BASE_DOMAIN,
  parseSlug,
} from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import {
  ActionButton,
  CopyButton,
  ProblemText,
  Question,
  TextField,
} from "../../offers/fields";
import { Card } from "../../shared/page/Card";
import { settingsProblem } from "../settingsProblem";
import { useT } from "../../shared/language/useT";

/** `<firma>.synergie.cc`: to copy, and to change after a question. */
export const SlugCard = ({ slug }: { slug: string | null }) => {
  const t = useT();
  const [save, { isLoading }] = useSaveCompanySlugMutation();
  const [draft, setDraft] = useState<string | null>(null);
  const [isAsking, setIsAsking] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [problem, setProblem] = useState<string | null>(null);
  const host = slug && slugHost(slug);
  const parsed = parseSlug(draft);

  const close = () => {
    setDraft(null);
    setIsAsking(false);
    setError(undefined);
    setProblem(null);
  };

  const ask = () => {
    setProblem(null);
    setError("error" in parsed ? parsed.error : undefined);
    setIsAsking("value" in parsed);
  };

  const submit = async () => {
    if ("error" in parsed) return;
    const result = await save(parsed.value);
    if (!("error" in result)) return close();
    const { message, fields } = settingsProblem(result.error);
    setIsAsking(false);
    setError(fields.slug);
    setProblem(fields.slug ? null : message);
  };

  return (
    <Card title={t("Ihre Adresse bei SYNERGIE")}>
      {host && (
        <p className="break-all text-lg font-semibold text-gray-900">{host}</p>
      )}
      <p className="mt-1 max-w-prose text-sm text-gray-600">
        {t(
          "Dort melden sich Ihre Leute und Kunden an. Links in E-Mails führen dorthin."
        )}
      </p>
      {draft === null ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {host && (
            <CopyButton text={t(`https://${host}`)}>
              {t("Adresse kopieren")}
            </CopyButton>
          )}
          <ActionButton variant="quiet" onClick={() => setDraft(slug ?? "")}>
            {t("Ändern")}
          </ActionButton>
        </div>
      ) : (
        <div className="mt-4 flex max-w-md flex-col gap-3">
          <TextField
            label={t("Neues Kürzel")}
            autoFocus
            value={draft}
            unit={`.${COMPANY_BASE_DOMAIN}`}
            error={t(error)}
            disabled={isLoading}
            onChange={(value) => {
              setDraft(value);
              setError(undefined);
              setIsAsking(false);
            }}
          />
          <ProblemText>{t(problem)}</ProblemText>
          {isAsking && "value" in parsed ? (
            <Question
              confirm={t("Ja, ändern")}
              isBusy={isLoading}
              onConfirm={submit}
              onCancel={() => setIsAsking(false)}
            >
              {t(
                `Ihre Adresse ist dann ${slugHost(parsed.value)}.${host ? ` Die alte führt noch ${FORMER_SLUG_DAYS} Tage zur neuen, danach nicht mehr.` : ""}`
              )}
            </Question>
          ) : (
            <div className="flex flex-wrap gap-2">
              <ActionButton
                variant="primary"
                disabled={"value" in parsed && parsed.value === slug}
                onClick={ask}
              >
                {t("Weiter")}
              </ActionButton>
              <ActionButton variant="quiet" onClick={close}>
                {t("Abbrechen")}
              </ActionButton>
            </div>
          )}
        </div>
      )}
    </Card>
  );
};

export default SlugCard;
