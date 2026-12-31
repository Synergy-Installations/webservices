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
        fields: { terms: "Bitte lesen und zustimmen." },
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
    <Card title="Ihre Firma" highlight>
      <div className="grid gap-4 sm:grid-cols-6">
        <TextField
          label="Name der Firma"
          autoFocus
          className="sm:col-span-6"
          value={draft.name}
          error={errors.name}
          onChange={set("name")}
        />
        <div className="text-sm text-gray-900 sm:col-span-6">
          <p className="mb-1">Was passt am besten?</p>
          <Choice
            label="Was passt am besten?"
            options={SIGN_UP_KINDS}
            value={draft.kind}
            onChange={(kind) => setDraft((current) => ({ ...current, kind }))}
          />
          <ProblemText className="mt-1">{errors.kind}</ProblemText>
        </div>
        <TextField
          label="Straße und Hausnummer"
          className="sm:col-span-6"
          value={draft.street}
          error={errors.street}
          onChange={set("street")}
        />
        <TextField
          label="Postleitzahl"
          className="sm:col-span-2"
          value={draft.postalCode}
          error={errors.postalCode}
          onChange={set("postalCode")}
        />
        <TextField
          label="Ort"
          className="sm:col-span-4"
          value={draft.city}
          error={errors.city}
          onChange={set("city")}
        />
        <TextField
          label="UID-Nummer (freiwillig)"
          className="sm:col-span-3"
          placeholder="ATU12345678"
          value={draft.uid}
          error={errors.uid}
          onChange={set("uid")}
        />
      </div>
      {terms.length > 0 && (
        <div className="mt-3">
          <CheckField
            checked={accepted}
            error={errors.terms}
            onChange={setAccepted}
            label={
              <>
                Ich lege die Firma mit der Berechtigung dazu an und stimme{" "}
                <LegalLinks links={terms} /> zu.
              </>
            }
          />
        </div>
      )}
      <ProblemText className="mt-3">{problem?.message}</ProblemText>
      <div className="mt-4">
        <ActionButton
          variant="primary"
          isBusy={isLoading || isSuccess}
          onClick={submit}
        >
          Firma anlegen
        </ActionButton>
      </div>
    </Card>
  );
};

export default SignUpForm;
