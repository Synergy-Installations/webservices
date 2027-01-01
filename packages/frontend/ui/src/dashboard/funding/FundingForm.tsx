"use client";

import { useState } from "react";
import {
  FUNDING_LABELS,
  FUNDING_LIMITS,
  FUNDING_PRODUCTS,
  type FundingInput,
  parseFunding,
} from "@com.synergy/frontend-backend-dashboard/adviser/funding";
import {
  ADVISER_PRODUCTS,
  type AdviserProduct,
} from "@com.synergy/frontend-backend-dashboard/adviser/topics";
import {
  type StoredFunding,
  useDeleteFundingMutation,
  useSaveFundingMutation,
} from "@com.synergy/frontend-backend-dashboard/api/funding";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  ActionButton,
  CheckField,
  ProblemText,
  Question,
  TextField,
} from "../offers/fields";
import { FIELDS_WRONG, type Problem, problemOf } from "../offers/problem";
import { useT } from "../shared/language/useT";
import { Card } from "../shared/page/Card";

const newFunding = (): FundingInput => ({
  agency: "",
  audience: "",
  measure: "",
  amount: "",
  requirements: "",
  combinable: "",
  link: "",
  validUntil: null,
  asOf: todayInVienna(),
  products: [],
  released: false,
});

export const FundingForm = ({
  funding,
  offered,
  onClose,
}: {
  /** null: a new entry. */
  funding: StoredFunding | null;
  /** What the company offers; undefined: everything. */
  offered?: readonly AdviserProduct[];
  onClose: () => void;
}) => {
  const t = useT();
  const [draft, setDraft] = useState<FundingInput>(funding ?? newFunding);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [asksDelete, setAsksDelete] = useState(false);
  const [save, { isLoading }] = useSaveFundingMutation();
  const [remove, { isLoading: isRemoving }] = useDeleteFundingMutation();
  const errors: Record<string, string | undefined> = problem?.fields ?? {};
  const set = <K extends keyof FundingInput>(
    field: K,
    value: FundingInput[K]
  ) => setDraft((before) => ({ ...before, [field]: value }));
  const text = (field: keyof typeof FUNDING_LIMITS) => ({
    label: t(FUNDING_LABELS[field]),
    value: draft[field],
    maxLength: FUNDING_LIMITS[field],
    error: t(errors[field]),
    onChange: (value: string) => set(field, value),
  });
  const toggle = (product: AdviserProduct, on: boolean) =>
    set(
      "products",
      on
        ? [...draft.products, product]
        : draft.products.filter((entry) => entry !== product)
    );

  const submit = async () => {
    const parsed = parseFunding(draft);
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    setProblem(null);
    const result = await save({
      id: funding?._id ?? null,
      funding: parsed.value,
    });
    if ("error" in result) setProblem(problemOf(result.error));
    else onClose();
  };

  const confirmDelete = async () => {
    if (!funding) return;
    const result = await remove(funding._id);
    setAsksDelete(false);
    if ("error" in result) setProblem(problemOf(result.error));
    else onClose();
  };

  return (
    <Card title={funding ? funding.measure : t("Neue Förderung")} highlight>
      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
        <TextField
          {...text("measure")}
          placeholder={t("z. B. Speicher nachrüsten")}
        />
        <TextField {...text("agency")} placeholder={t("Wer zahlt sie aus?")} />
        <TextField
          {...text("audience")}
          placeholder={t("z. B. Privatpersonen")}
        />
        <TextField
          {...text("amount")}
          placeholder={t("z. B. bis 30 % der Kosten")}
        />
        <TextField
          label={t(FUNDING_LABELS.validUntil)}
          type="date"
          help={t("Letzter Tag. Leer lassen, wenn es keine Frist gibt.")}
          value={draft.validUntil ?? ""}
          error={t(errors.validUntil)}
          onChange={(value) => set("validUntil", value || null)}
        />
        <TextField
          label={t(FUNDING_LABELS.asOf)}
          type="date"
          help={t(
            "Wann haben Sie die Seite der Förderstelle zuletzt angesehen?"
          )}
          value={draft.asOf}
          error={t(errors.asOf)}
          onChange={(value) => set("asOf", value)}
        />
      </div>
      <div className="mt-3 grid gap-3">
        <TextField {...text("link")} placeholder="https://" />
        <TextField {...text("requirements")} rows={3} />
        <TextField {...text("combinable")} rows={2} />
      </div>
      <fieldset className="mt-4">
        <legend className="text-sm text-gray-900">
          {t(FUNDING_LABELS.products)}
        </legend>
        <div className="grid sm:grid-cols-2">
          {ADVISER_PRODUCTS.filter(
            (product) =>
              !offered ||
              offered.includes(product) ||
              funding?.products.includes(product)
          ).map((product) => (
            <CheckField
              key={product}
              label={t(FUNDING_PRODUCTS[product])}
              checked={draft.products.includes(product)}
              onChange={(on) => toggle(product, on)}
            />
          ))}
        </div>
        <ProblemText>{t(errors.products)}</ProblemText>
      </fieldset>
      <CheckField
        label={t(FUNDING_LABELS.released)}
        help={t(
          "Bitte nur, wenn Sie die Angaben bei der Förderstelle geprüft haben. Nach der Frist verschwindet sie von selbst."
        )}
        checked={draft.released}
        onChange={(on) => set("released", on)}
      />
      <ProblemText className="mt-3">{t(problem?.message)}</ProblemText>
      <div className="mt-4 flex flex-wrap gap-2">
        <ActionButton variant="primary" isBusy={isLoading} onClick={submit}>
          {t("Speichern")}
        </ActionButton>
        <ActionButton variant="quiet" disabled={isLoading} onClick={onClose}>
          {t("Abbrechen")}
        </ActionButton>
        {funding && !asksDelete && (
          <ActionButton
            variant="quiet"
            disabled={isLoading}
            onClick={() => setAsksDelete(true)}
          >
            {t("Löschen")}
          </ActionButton>
        )}
      </div>
      {asksDelete && (
        <div className="mt-3">
          <Question
            confirm={t("Löschen")}
            isBusy={isRemoving}
            onConfirm={confirmDelete}
            onCancel={() => setAsksDelete(false)}
          >
            {t(
              "Diese Förderung löschen? Sie verschwindet auch von der Website."
            )}
          </Question>
        </div>
      )}
    </Card>
  );
};

export default FundingForm;
