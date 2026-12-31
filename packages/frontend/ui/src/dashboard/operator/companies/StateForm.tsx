"use client";

import { useState } from "react";
import {
  type OpenedCompany,
  useSetCompanyStateMutation,
} from "@com.synergy/frontend-backend-dashboard/api/companies";
import { STATE_NAMES } from "@com.synergy/frontend-backend-dashboard/companies/addressRules";
import type { CompanyState } from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import { Choice, ProblemText, Question, TextField } from "../../offers/fields";
import {
  type SettingsProblem,
  settingsProblem,
} from "../../settings/settingsProblem";
import { STATE_HELP } from "./companyDisplay";
import { useT } from "../../shared/language/useT";

/** Another state for a company: with the reason, after a question. */
export const StateForm = ({ company }: { company: OpenedCompany }) => {
  const t = useT();
  const [save, { isLoading }] = useSetCompanyStateMutation();
  const [state, setState] = useState<CompanyState>(company.state);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<SettingsProblem | null>(null);

  const submit = async () => {
    if (!reason.trim()) {
      setProblem({
        message: "",
        fields: { reason: t("Bitte kurz sagen, warum.") },
      });
      return;
    }
    setProblem(null);
    const result = await save({ id: company.id, state, reason });
    if ("error" in result) setProblem(settingsProblem(result.error));
  };

  return (
    <div className="flex flex-col gap-3">
      <Choice
        label={t("Zustand")}
        options={t.all(STATE_NAMES)}
        value={state}
        onChange={(next) => {
          setState(next);
          setProblem(null);
        }}
      />
      {state !== company.state && (
        <Question
          confirm={t(`Ja, auf „${STATE_NAMES[state]}“ stellen`)}
          variant={state === "active" ? "primary" : "danger"}
          isBusy={isLoading}
          onConfirm={submit}
          onCancel={() => {
            setState(company.state);
            setProblem(null);
          }}
        >
          <p className="font-semibold">
            {t(`${company.name} auf „${STATE_NAMES[state]}“ stellen?`)}
          </p>
          <p className="mb-3 mt-1">{t(STATE_HELP[state])}</p>
          <TextField
            label={t("Grund")}
            rows={2}
            maxLength={300}
            help={t(
              "Steht in Ihrem Änderungsprotokoll, die Firma sieht ihn nicht."
            )}
            value={reason}
            error={problem?.fields.reason}
            onChange={setReason}
          />
          <ProblemText className="mt-2">{t(problem?.message)}</ProblemText>
        </Question>
      )}
    </div>
  );
};

export default StateForm;
