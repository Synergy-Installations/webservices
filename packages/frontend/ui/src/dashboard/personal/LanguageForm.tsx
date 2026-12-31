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

/** „Sprache“ */
export const LanguageForm = () => {
  const query = useGetPersonalProfileQuery();
  const [save, { isLoading, originalArgs, isSuccess, error }] =
    useSavePersonalProfileMutation();
  if (!query.data) return <SettingsLoading query={query} />;
  const chosen =
    (isLoading ? originalArgs?.language : null) ??
    query.data.data.language ??
    "de";
  return (
    <div>
      <Choice<Language>
        label="Sprache des Dashboards"
        options={LANGUAGES}
        value={chosen}
        onChange={(language) => save({ language })}
      />
      <p className="mt-3 text-sm text-gray-600">
        Die englische Fassung ist noch in Arbeit. Bis sie fertig ist, bleibt das
        Dashboard auf Deutsch.
      </p>
      <p role="status" className="mt-2 text-sm text-green-800">
        {isSuccess && "Gespeichert"}
      </p>
      <ProblemText>{error && settingsProblem(error).message}</ProblemText>
    </div>
  );
};

export default LanguageForm;
