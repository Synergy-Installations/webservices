"use client";

import { useId, useState } from "react";
import {
  useGetCompanySettingsQuery,
  useSaveCompanySettingsMutation,
} from "@com.synergy/frontend-backend-dashboard/api/settings";
import {
  Company,
  COMPANY_FIELDS,
  COMPANY_LOGOS,
  CompanyField,
  formatIban,
  parseCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/company";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Card } from "../shared/page/Card";
import { inputClasses } from "../shared/page/classes";
import { LookCard } from "./LookCard";
import { SaveRow } from "./SaveRow";
import { SettingsLoading } from "./SettingsLoading";
import {
  FIELDS_WRONG,
  SettingsProblem,
  settingsProblem,
} from "./settingsProblem";
import {
  isLanguage,
  type Language,
  LANGUAGES,
} from "@com.synergy/frontend-backend-dashboard/portal/personal";
import { Choice } from "../offers/fields";
import { useT } from "../shared/language/useT";

const GROUPS: { title: string; fields: CompanyField[] }[] = [
  {
    title: "Firma",
    fields: ["name", "street", "postalCode", "city", "phone", "email", "web"],
  },
  { title: "Rechtliches", fields: ["uid", "registerNumber", "registerCourt"] },
  { title: "Bankverbindung", fields: ["bank", "iban", "bic"] },
];

const INPUT_TYPES: Partial<Record<CompanyField, string>> = {
  email: "email",
  phone: "tel",
};

const shown = (company: Company): Company => ({
  ...company,
  iban: formatIban(company.iban),
});

/** „Firmendaten“: what stands at the top and bottom of every PDF. */
export const CompanyForm = () => {
  const query = useGetCompanySettingsQuery();
  const { isOperator } = useAccess();
  const { isOn } = useFeatures();
  const data = query.data?.data;
  if (!data) return <SettingsLoading query={query} />;
  return (
    <>
      <CompanyFields stored={data} hasFixedLogos={isOperator} />
      {isOn("companies") && <LookCard className="mt-6" />}
    </>
  );
};

const CompanyFields = ({
  stored,
  hasFixedLogos,
}: {
  stored: Company;
  /** The logos that are part of the website are those of SYNERGIE. */
  hasFixedLogos: boolean;
}) => {
  const t = useT();
  const [save, { isLoading }] = useSaveCompanySettingsMutation();
  const [draft, setDraft] = useState<Company>(() => shown(stored));
  const [isSaved, setIsSaved] = useState(false);
  const [problem, setProblem] = useState<SettingsProblem | null>(null);
  const logoName = useId();
  const errors = problem?.fields ?? {};

  const set = (field: CompanyField, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setIsSaved(false);
  };

  const submit = async () => {
    const parsed = parseCompany(draft);
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    setProblem(null);
    const result = await save(parsed.value);
    if ("error" in result) {
      setProblem(settingsProblem(result.error));
      return;
    }
    setDraft(shown(result.data!.data));
    setIsSaved(true);
  };

  return (
    <>
      <p className="mb-4 max-w-prose text-sm text-gray-600">
        {t("Was leer ist, erscheint dort nicht.")}
      </p>
      <div className="flex flex-col gap-4">
        {GROUPS.map(({ title, fields }) => (
          <Card key={title} title={title}>
            <div className="grid gap-3 sm:grid-cols-2">
              {fields.map((field) => (
                <label key={field} className="text-sm text-gray-900">
                  <span className="mb-1 block">
                    {t(COMPANY_FIELDS[field].label)}
                  </span>
                  <input
                    type={INPUT_TYPES[field] ?? "text"}
                    autoComplete="off"
                    maxLength={COMPANY_FIELDS[field].maxLength}
                    value={draft[field]}
                    onChange={(event) => set(field, event.target.value)}
                    aria-invalid={!!errors[field]}
                    className={`${inputClasses} ${errors[field] ? "!border-red-600" : ""}`}
                  />
                  {errors[field] && (
                    <span className="mt-1 block text-red-700">
                      {t(errors[field])}
                    </span>
                  )}
                </label>
              ))}
            </div>
          </Card>
        ))}
        <Card title={t("Sprache")}>
          <Choice<Language>
            label={t("Sprache des Dashboards für alle in der Firma")}
            options={LANGUAGES}
            value={isLanguage(draft.language) ? draft.language : "de"}
            onChange={(language) => set("language", language)}
          />
          <p className="mt-3 max-w-prose text-sm text-gray-600">
            {t(
              "Wer für sich selbst eine Sprache gewählt hat, behält sie. PDFs bleiben auf Deutsch."
            )}
          </p>
        </Card>
        {hasFixedLogos && (
          <Card title={t("Logo auf PDFs")}>
            <fieldset>
              <legend className="sr-only">{t("Logo auf PDFs")}</legend>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {COMPANY_LOGOS.map(({ path, label }) => (
                  <label
                    key={path || "none"}
                    className={`flex cursor-pointer flex-col items-center gap-2 rounded-lg border p-3 text-center text-sm text-gray-900 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-cyan-700 ${
                      draft.logo === path
                        ? "border-cyan-700 bg-cyan-50"
                        : "border-gray-300 bg-white hover:border-gray-400"
                    }`}
                  >
                    <input
                      type="radio"
                      name={logoName}
                      checked={draft.logo === path}
                      onChange={() => set("logo", path)}
                      className="sr-only"
                    />
                    <span className="flex h-12 items-center">
                      {path && (
                        <img
                          src={path}
                          alt=""
                          className="max-h-12 max-w-full"
                        />
                      )}
                    </span>
                    {t(label)}
                  </label>
                ))}
              </div>
            </fieldset>
          </Card>
        )}
      </div>
      <SaveRow
        isDirty={JSON.stringify(draft) !== JSON.stringify(shown(stored))}
        isSaving={isLoading}
        isSaved={isSaved}
        problem={t(problem?.message ?? null)}
        onSave={submit}
        onDiscard={() => {
          setDraft(shown(stored));
          setProblem(null);
        }}
      />
    </>
  );
};

export default CompanyForm;
