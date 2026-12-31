"use client";

import { useState } from "react";
import { useCreateCompanyMutation } from "@com.synergy/frontend-backend-dashboard/api/companies";
import { suggestSlug } from "@com.synergy/frontend-backend-dashboard/companies/addressRules";
import {
  COMPANY_BASE_DOMAIN,
  NEW_COMPANY_KINDS,
  type NewCompanyKind,
  parseNewCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import {
  ActionButton,
  Choice,
  ProblemText,
  TextField,
} from "../../offers/fields";
import {
  FIELDS_WRONG,
  type SettingsProblem,
  settingsProblem,
} from "../../settings/settingsProblem";
import { Card } from "../../shared/page/Card";
import { useT } from "../../shared/language/useT";

/** Creates a company and invites its first admin. */
export const NewCompanyForm = ({
  onDone,
  onCancel,
}: {
  /** With a sentence about what happened. */
  onDone: (message: string) => void;
  onCancel: () => void;
}) => {
  const t = useT();
  const [create, { isLoading }] = useCreateCompanyMutation();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<NewCompanyKind>("subcontractor");
  /** Null: goes along with the name. */
  const [typedSlug, setTypedSlug] = useState<string | null>(null);
  const [adminEmail, setAdminEmail] = useState("");
  const [problem, setProblem] = useState<SettingsProblem | null>(null);
  const errors = problem?.fields ?? {};
  const slug = typedSlug ?? suggestSlug(name);

  const submit = async () => {
    const parsed = parseNewCompany({ name, kind, slug, adminEmail });
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    setProblem(null);
    const result = await create(parsed.value);
    if ("error" in result) setProblem(settingsProblem(result.error));
    else onDone(result.data!.data.message);
  };

  return (
    <Card title={t("Neue Firma")} highlight>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t("Name")}
          autoFocus
          className="sm:col-span-2"
          value={name}
          error={t(errors.name)}
          onChange={setName}
        />
        <div className="text-sm text-gray-900 sm:col-span-2">
          <p className="mb-1">{t("Art")}</p>
          <Choice
            label={t("Art")}
            options={t.all(NEW_COMPANY_KINDS)}
            value={kind}
            onChange={setKind}
          />
          <ProblemText className="mt-1">{t(errors.kind)}</ProblemText>
        </div>
        <TextField
          label={t("Kürzel für die Adresse")}
          value={slug}
          unit={`.${COMPANY_BASE_DOMAIN}`}
          error={t(errors.slug)}
          onChange={setTypedSlug}
        />
        <TextField
          label={t("E-Mail-Adresse der ersten Person")}
          type="email"
          help={t("Sie bekommt eine Einladung und richtet alles Weitere ein.")}
          value={adminEmail}
          error={t(errors.adminEmail)}
          onChange={setAdminEmail}
        />
      </div>
      <ProblemText className="mt-3">{t(problem?.message)}</ProblemText>
      <div className="mt-4 flex flex-wrap gap-2">
        <ActionButton variant="primary" isBusy={isLoading} onClick={submit}>
          {t("Anlegen und einladen")}
        </ActionButton>
        <ActionButton variant="quiet" disabled={isLoading} onClick={onCancel}>
          {t("Abbrechen")}
        </ActionButton>
      </div>
    </Card>
  );
};

export default NewCompanyForm;
