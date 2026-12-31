"use client";

import { useMemo, useState } from "react";
import { useSaveInvoiceDataMutation } from "@com.synergy/frontend-backend-dashboard/api/billing";
import {
  COUNTRIES,
  INVOICE_FIELDS,
  type InvoiceData,
  type InvoiceField,
  parseInvoiceData,
  type UidCheck,
} from "@com.synergy/frontend-backend-dashboard/billing/vat";
import {
  ActionButton,
  ProblemText,
  SelectField,
  TextField,
} from "../offers/fields";
import { FIELDS_WRONG, type Problem, problemOf } from "../offers/problem";
import type { Language } from "@com.synergy/frontend-backend-dashboard/portal/personal";
import { useLanguage, useT } from "../shared/language/useT";

const UID_TEXTS: Record<UidCheck["state"], string> = {
  none: "",
  pending:
    "Die UID wird noch geprüft. Bis dahin steht die Umsatzsteuer auf der Rechnung.",
  valid: "Die UID ist geprüft.",
  invalid:
    "Diese UID ist laut EU-Abfrage nicht gültig. Deshalb steht die Umsatzsteuer auf der Rechnung.",
};

/** Austria first, then by name. */
function countryOptions(language: Language): Record<string, string> {
  const names = new Intl.DisplayNames([language === "en" ? "en-GB" : "de"], {
    type: "region",
  });
  const entries = COUNTRIES.map(
    (code) => [code, names.of(code) ?? code] as const
  ).sort(([a, nameA], [b, nameB]) =>
    a === "AT" ? -1 : b === "AT" ? 1 : nameA.localeCompare(nameB, language)
  );
  return Object.fromEntries(entries);
}

/** Who the invoice goes to. The tax depends on it, so it is only here. */
export const InvoiceDataForm = ({
  stored,
  uidCheck,
  onSaved,
  onCancel,
}: {
  stored: InvoiceData;
  uidCheck: UidCheck;
  onSaved: () => void;
  onCancel?: () => void;
}) => {
  const t = useT();
  const [save, { isLoading }] = useSaveInvoiceDataMutation();
  const [draft, setDraft] = useState(stored);
  const [problem, setProblem] = useState<Problem | null>(null);
  const language = useLanguage();
  const countries = useMemo(() => countryOptions(language), [language]);

  const submit = async () => {
    const parsed = parseInvoiceData(draft);
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    setProblem(null);
    const result = await save(parsed.value);
    if ("error" in result) setProblem(problemOf(result.error));
    else onSaved();
  };

  const field = (name: InvoiceField, help?: string) => (
    <TextField
      label={t(INVOICE_FIELDS[name].label)}
      type={name === "email" ? "email" : "text"}
      maxLength={INVOICE_FIELDS[name].maxLength}
      value={draft[name]}
      error={t(problem?.fields[name])}
      help={t(help)}
      onChange={(value) => setDraft({ ...draft, [name]: value })}
    />
  );
  const isSameUid =
    draft.uid === uidCheck.uid && draft.country === stored.country;

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2">
        {field("company")}
        {field("street")}
        {field("postalCode")}
        {field("city")}
        <SelectField
          label={t(INVOICE_FIELDS.country.label)}
          options={countries}
          value={draft.country}
          error={problem?.fields.country}
          onChange={(country) => setDraft({ ...draft, country })}
        />
        {field(
          "uid",
          (isSameUid && UID_TEXTS[uidCheck.state]) ||
            t(
              draft.country === "AT"
                ? "Wenn Sie eine haben, z. B. ATU12345678."
                : "Mit geprüfter UID kommt in anderen EU-Ländern keine Umsatzsteuer dazu."
            )
        )}
        {field("email", t("Dorthin kommen Rechnungen und Hinweise zum Abo."))}
      </div>
      <ProblemText className="mt-3">{t(problem?.message)}</ProblemText>
      <div className="mt-4 flex flex-wrap gap-2">
        <ActionButton variant="primary" isBusy={isLoading} onClick={submit}>
          {t(onCancel ? "Speichern" : "Speichern und weiter")}
        </ActionButton>
        {onCancel && (
          <ActionButton disabled={isLoading} onClick={onCancel}>
            {t("Abbrechen")}
          </ActionButton>
        )}
      </div>
    </div>
  );
};

export default InvoiceDataForm;
