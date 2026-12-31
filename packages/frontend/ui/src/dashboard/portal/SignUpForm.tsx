"use client";

import { useState } from "react";
import { useSignUpCompanyMutation } from "@com.synergy/frontend-backend-dashboard/api/companyStart";
import type { LegalLink } from "@com.synergy/frontend-backend-dashboard/companies/legal";
import {
  parseSignUp,
  SIGN_UP_KINDS,
  type SignUpInput,
} from "@com.synergy/frontend-backend-dashboard/portal/signUpRules";
import { LegalLinks } from "../companies/LegalLinks";
import {
  ActionButton,
  CheckField,
  Choice,
  ProblemText,
  TextField,
} from "../offers/fields";
import {
  FIELDS_WRONG,
  type SettingsProblem,
  settingsProblem,
} from "../settings/settingsProblem";
import { Card } from "../shared/page/Card";
import { inParts } from "../shared/language/inParts";
import { useT } from "../shared/language/useT";

const EMPTY: SignUpInput = {
  name: "",
  kind: "subcontractor",
  street: "",
  postalCode: "",
  city: "",
  uid: "",
};

/** The first step: which company it is. Afterwards it exists. */
export const SignUpForm = ({
  terms,
  onDone,
}: {
  /** What they have to say yes to; empty if nothing is published. */
  terms: readonly LegalLink[];
  onDone: (company: { id: string; awaitsRelease: boolean }) => void;
}) => {
  const t = useT();
  const [signUp, { isLoading, isSuccess }] = useSignUpCompanyMutation();
  const [draft, setDraft] = useState(EMPTY);
  const [accepted, setAccepted] = useState(false);
  const [problem, setProblem] = useState<SettingsProblem | null>(null);
  const errors = problem?.fields ?? {};
  const set = (field: keyof SignUpInput) => (value: string) =>
    setDraft((current) => ({ ...current, [field]: value }));

  const submit = async () => {
    const parsed = parseSignUp(draft);
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    if (terms.length && !accepted) {
      setProblem({
        message: FIELDS_WRONG,
        fields: { terms: t("Bitte lesen und zustimmen.") },
      });
      return;
    }
    setProblem(null);
    const result = await signUp({
      ...parsed.value,
      textIds: terms.map(({ id }) => id),
    });
    if ("error" in result) setProblem(settingsProblem(result.error));
    else onDone(result.data!.data);
  };

  return (
    <Card title={t("Ihre Firma")} highlight>
      <div className="grid gap-4 sm:grid-cols-6">
        <TextField
          label={t("Name der Firma")}
          autoFocus
          className="sm:col-span-6"
          value={draft.name}
          error={t(errors.name)}
          onChange={set("name")}
        />
        <div className="text-sm text-gray-900 sm:col-span-6">
          <p className="mb-1">{t("Was passt am besten?")}</p>
          <Choice
            label={t("Was passt am besten?")}
            options={t.all(SIGN_UP_KINDS)}
            value={draft.kind}
            onChange={(kind) => setDraft((current) => ({ ...current, kind }))}
          />
          <ProblemText className="mt-1">{t(errors.kind)}</ProblemText>
        </div>
        <TextField
          label={t("Straße und Hausnummer")}
          className="sm:col-span-6"
          value={draft.street}
          error={t(errors.street)}
          onChange={set("street")}
        />
        <TextField
          label={t("Postleitzahl")}
          className="sm:col-span-2"
          value={draft.postalCode}
          error={t(errors.postalCode)}
          onChange={set("postalCode")}
        />
        <TextField
          label={t("Ort")}
          className="sm:col-span-4"
          value={draft.city}
          error={t(errors.city)}
          onChange={set("city")}
        />
        <TextField
          label={t("UID-Nummer (freiwillig)")}
          className="sm:col-span-3"
          placeholder={t("ATU12345678")}
          value={draft.uid}
          error={t(errors.uid)}
          onChange={set("uid")}
        />
      </div>
      {terms.length > 0 && (
        <div className="mt-3">
          <CheckField
            checked={accepted}
            error={t(errors.terms)}
            onChange={setAccepted}
            label={
              <>
                {inParts(
                  t(
                    "Ich lege die Firma mit der Berechtigung dazu an und stimme <1></1> zu."
                  ),
                  () => (
                    <LegalLinks links={terms} />
                  )
                )}
              </>
            }
          />
        </div>
      )}
      <ProblemText className="mt-3">{t(problem?.message)}</ProblemText>
      <div className="mt-4">
        <ActionButton
          variant="primary"
          isBusy={isLoading || isSuccess}
          onClick={submit}
        >
          {t("Firma anlegen")}
        </ActionButton>
      </div>
    </Card>
  );
};

export default SignUpForm;
