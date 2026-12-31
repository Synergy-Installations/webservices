"use client";

import { useAddPaymentMutation } from "@com.synergy/frontend-backend-dashboard/api/payments";
import {
  type Balance,
  PAYMENT_LIMITS,
  parsePayment,
} from "@com.synergy/frontend-backend-dashboard/closing/payments";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { centsToInput } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { useState } from "react";
import { ActionButton, ProblemText, TextField } from "../offers/fields";
import { FIELDS_WRONG, problemOf, type Problem } from "../offers/problem";
import { useT } from "../shared/language/useT";

/** Money that arrived; starts with everything that is open. */
export const PaymentForm = ({
  submitId,
  invoiceId,
  balance,
  onDone,
}: {
  submitId: string;
  invoiceId: string;
  balance: Balance;
  onDone: () => void;
}) => {
  const t = useT();
  const [draft, setDraft] = useState({
    cents: balance.openCents ? centsToInput(balance.openCents) : "",
    day: todayInVienna(),
    note: "",
  });
  const [problem, setProblem] = useState<Problem | null>(null);
  const [add, { isLoading }] = useAddPaymentMutation();
  const set = (field: keyof typeof draft) => (value: string) =>
    setDraft((before) => ({ ...before, [field]: value }));

  const save = async () => {
    const parsed = parsePayment(draft);
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    setProblem(null);
    const result = await add({ submitId, invoiceId, ...draft });
    if (result.error) setProblem(problemOf(result.error));
    else onDone();
  };

  return (
    <form
      className="rounded-lg bg-gray-50 p-3 sm:p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!isLoading) void save();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label={t("Betrag")}
          numeric
          unit="€"
          autoFocus
          value={draft.cents}
          error={problem?.fields.cents}
          help={t("Auch ein Teil geht. Rückzahlung mit Minus davor.")}
          onChange={set("cents")}
        />
        <TextField
          label={t("Eingegangen am")}
          type="date"
          value={draft.day}
          error={problem?.fields.day}
          onChange={set("day")}
        />
      </div>
      <TextField
        className="mt-3"
        label={t("Notiz (wenn Sie möchten)")}
        placeholder={t("z. B. bar bezahlt")}
        maxLength={PAYMENT_LIMITS.note}
        value={draft.note}
        error={problem?.fields.note}
        onChange={set("note")}
      />
      <ProblemText className="mt-3">{t(problem?.message)}</ProblemText>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <ActionButton variant="primary" isBusy={isLoading} onClick={save}>
          {t("Zahlung speichern")}
        </ActionButton>
        <ActionButton disabled={isLoading} onClick={onDone}>
          {t("Abbrechen")}
        </ActionButton>
      </div>
    </form>
  );
};

export default PaymentForm;
