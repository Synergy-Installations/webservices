"use client";

import {
  useGetPersonalProfileQuery,
  useSavePersonalProfileMutation,
} from "@com.synergy/frontend-backend-dashboard/api/personal";
import {
  type Language,
  LANGUAGES,
} from "@com.synergy/frontend-backend-dashboard/portal/personal";
import { Choice, ProblemText } from "../offers/fields";
import { SettingsLoading } from "../settings/SettingsLoading";
import { settingsProblem } from "../settings/settingsProblem";
import { useOpenInLanguage } from "../shared/language/ownLanguage";
import { useLanguage, useT } from "../shared/language/useT";

/** „Sprache“ */
export const LanguageForm = () => {
  const t = useT();
  const query = useGetPersonalProfileQuery();
  const [save, { isLoading, originalArgs, isSuccess, error }] =
    useSavePersonalProfileMutation();
  const shown = useLanguage();
  const openInLanguage = useOpenInLanguage();
  if (!query.data) return <SettingsLoading query={query} />;
  const chosen =
    (isLoading ? originalArgs?.language : null) ??
    query.data.data.language ??
    shown;
  const choose = async (language: Language) => {
    const result = await save({ language });
    if (!("error" in result) && language !== shown) openInLanguage(language);
  };
  return (
    <div>
      <Choice<Language>
        label={t("Sprache des Dashboards")}
        options={LANGUAGES}
        value={chosen}
        onChange={choose}
      />
      <p className="mt-3 text-sm text-gray-600">
        {t(
          "Auch E-Mails und Mitteilungen bekommen Sie in dieser Sprache. PDFs und Texte, die jemand geschrieben hat, bleiben, wie sie sind."
        )}
      </p>
      <p role="status" className="mt-2 text-sm text-green-800">
        {isSuccess && t("Gespeichert")}
      </p>
      <ProblemText>{t(error && settingsProblem(error).message)}</ProblemText>
    </div>
  );
};

export default LanguageForm;
