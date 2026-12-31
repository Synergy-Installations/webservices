"use client";

import { useState } from "react";
import { useAnswerOfferMutation } from "@com.synergy/frontend-backend-dashboard/api/offer";
import {
  ANSWER_LIMITS,
  parseAnswer,
} from "@com.synergy/frontend-backend-dashboard/offers/offer";
import { useCompanyName } from "../companies/useCompanyName";
import { ActionButton, CheckField, ProblemText, TextField } from "./fields";
import { FIELDS_WRONG, Problem, problemOf } from "./problem";
import { useT } from "../shared/language/useT";

/**
 * Yes or no to an offer: from the customer, or from the office after a call.
 * `online` is the customer; then an acceptance has to be confirmed.
 */
export const AnswerForm = ({
  submitId,
  offerId,
  version,
  accepted,
  online,
  startName = "",
  total,
  onClose,
}: {
  submitId: string;
  offerId: string;
  version: number;
  accepted: boolean;
  online: boolean;
  startName?: string;
  /** „12.345,00 €“ */
  total: string;
  onClose: () => void;
}) => {
  const t = useT();
  const companyName = useCompanyName();
  const [name, setName] = useState(startName);
  const [reason, setReason] = useState("");
  const [binding, setBinding] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [answer, { isLoading }] = useAnswerOfferMutation();
  const errors = problem?.fields ?? {};
  // Of a company in which two people agree together.
  const [isWaiting, setIsWaiting] = useState(false);

  const submit = async () => {
    const body = { accepted, name, reason, version, binding };
    const parsed = parseAnswer(body, { online });
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    setProblem(null);
    const result = await answer({ submitId, offerId, ...body });
    if ("error" in result) setProblem(problemOf(result.error));
    else if (result.data.data.isWaiting) setIsWaiting(true);
    else onClose();
  };

  if (isWaiting) {
    return (
      <div
        role="status"
        className="rounded-lg bg-gray-50 p-3 text-sm text-gray-900 sm:p-4"
      >
        <p className="mb-3">
          {t(
            "Ihre Freigabe ist gespeichert. In Ihrer Firma geben zwei Personen gemeinsam frei: Angenommen ist das Angebot, sobald noch jemand zustimmt."
          )}
        </p>
        <ActionButton onClick={onClose}>{t("Schließen")}</ActionButton>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-gray-50 p-3 sm:p-4">
      <p className="font-semibold text-gray-900">
        {t(
          online
            ? accepted
              ? `Angebot über ${total} annehmen`
              : "Angebot ablehnen"
            : accepted
              ? "Zusage des Kunden eintragen"
              : "Absage des Kunden eintragen"
        )}
      </p>
      <TextField
        label={t(online ? "Ihr Name" : "Wer hat es gesagt?")}
        value={name}
        maxLength={ANSWER_LIMITS.name}
        error={t(errors.name)}
        onChange={setName}
      />
      {(!online || !accepted) && (
        <TextField
          label={t(
            online
              ? "Was passt nicht? (freiwillig)"
              : accepted
                ? "Wie kam die Zusage? Zum Beispiel: Telefonat am Montag"
                : "Grund (wenn bekannt)"
          )}
          rows={3}
          value={reason}
          maxLength={ANSWER_LIMITS.reason}
          error={t(errors.reason)}
          onChange={setReason}
        />
      )}
      {online && accepted && (
        <CheckField
          label={t(
            `Ich nehme das Angebot verbindlich an und beauftrage ${companyName} mit den angeführten Leistungen.`
          )}
          checked={binding}
          error={t(errors.binding)}
          onChange={setBinding}
        />
      )}
      <ProblemText>{t(problem?.message)}</ProblemText>
      <div className="flex flex-col gap-2 sm:flex-row">
        <ActionButton
          variant={accepted ? "primary" : "danger"}
          isBusy={isLoading}
          onClick={submit}
        >
          {t(
            online
              ? accepted
                ? "Verbindlich annehmen"
                : "Ablehnen"
              : "Eintragen"
          )}
        </ActionButton>
        <ActionButton disabled={isLoading} onClick={onClose}>
          {t("Abbrechen")}
        </ActionButton>
      </div>
    </div>
  );
};

export default AnswerForm;
