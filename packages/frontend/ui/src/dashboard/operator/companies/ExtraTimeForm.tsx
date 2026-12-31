"use client";

import { useState } from "react";
import { useSaveAgreementMutation } from "@com.synergy/frontend-backend-dashboard/api/billing";
import type { OpenedCompany } from "@com.synergy/frontend-backend-dashboard/api/companies";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { dayText } from "../../billing/texts";
import { TextField } from "../../offers/fields";
import { SaveRow } from "../../settings/SaveRow";
import { settingsProblem } from "../../settings/settingsProblem";
import { Card } from "../../shared/page/Card";

/** Without a plan: until when that goes, and more time for this company. */
export const ExtraTimeForm = ({
  company,
}: {
  company: Pick<OpenedCompany, "id" | "withoutPlan">;
}) => {
  const { withoutPlan } = company;
  const stored = withoutPlan?.extraTimeUntil
    ? todayInVienna(new Date(withoutPlan.extraTimeUntil))
    : "";
  const [until, setUntil] = useState(stored);
  const [save, { isLoading, isSuccess, error }] = useSaveAgreementMutation();
  if (!withoutPlan) return null;
  const lockDay = dayText(withoutPlan.lockAt);
  return (
    <Card title="Noch kein Paket">
      <p className="mb-3 max-w-prose text-sm text-gray-900">
        {withoutPlan.isLocked
          ? `Seit ${lockDay} kann die Firma nur noch lesen, weil ein Paket fehlt. Aufträge anderer Firmen kann sie weiterhin erledigen.`
          : `Bis ${lockDay} geht es ohne Paket. Danach kann die Firma nur noch lesen.`}
      </p>
      <TextField
        label="Mehr Zeit bis"
        type="date"
        className="max-w-xs"
        help="Bis zu diesem Tag kann die Firma auch ohne Paket arbeiten."
        value={until}
        onChange={setUntil}
      />
      <SaveRow
        isDirty={until !== stored}
        isSaving={isLoading}
        isSaved={isSuccess}
        problem={error ? settingsProblem(error).message : null}
        onSave={() =>
          save({ companyId: company.id, extraTimeUntil: until || null })
        }
        onDiscard={() => setUntil(stored)}
      />
    </Card>
  );
};

export default ExtraTimeForm;
