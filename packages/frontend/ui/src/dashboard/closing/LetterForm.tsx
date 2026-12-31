"use client";

import type { Receiver } from "@com.synergy/frontend-backend-dashboard/api/payments";
import {
  type LetterKind,
  LETTERS,
} from "@com.synergy/frontend-backend-dashboard/closing/payments";
import { isEmail } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useState } from "react";
import { CheckField, ProblemText, Question, TextField } from "../offers/fields";
import { FIELDS_WRONG, problemOf, type Problem } from "../offers/problem";
import { useT } from "../shared/language/useT";

/** Asks once more before an invoice, a reminder or a Mahnung goes out. */
export const LetterForm = ({
  kind,
  mailTo,
  termDay: suggested,
  isBusy,
  children,
  send,
  onClose,
}: {
  kind: LetterKind;
  /** Address of the customer; "" if there is none. */
  mailTo: string;
  /** Suggested new last day to pay; none for the invoice itself. */
  termDay?: string;
  isBusy: boolean;
  /** What it is about, in a sentence. */
  children: React.ReactNode;
  send: (
    letter: Receiver & { termDay: string }
  ) => Promise<{ error?: unknown }>;
  onClose: () => void;
}) => {
  const t = useT();
  const [to, setTo] = useState(mailTo);
  const [isByHand, setIsByHand] = useState(false);
  const [termDay, setTermDay] = useState(suggested ?? "");
  const [problem, setProblem] = useState<Problem | null>(null);
  const name = LETTERS[kind];

  const run = async () => {
    const address = to.trim();
    if (!isByHand && !isEmail(address)) {
      setProblem({
        message: FIELDS_WRONG,
        fields: { to: t("Bitte eine gültige E-Mail-Adresse eintragen.") },
      });
      return;
    }
    setProblem(null);
    const result = await send({
      ...(isByHand ? { isByHand: true as const } : { to: address }),
      termDay,
    });
    if (result.error) setProblem(problemOf(result.error));
    else onClose();
  };

  return (
    <Question
      confirm={t(isByHand ? "Vermerken" : `${name} jetzt schicken`)}
      isBusy={isBusy}
      onConfirm={run}
      onCancel={onClose}
    >
      <div className="space-y-3">
        <p>{children}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {!isByHand && (
            <TextField
              label={t("Geht an")}
              type="email"
              value={to}
              error={problem?.fields.to}
              help={t(
                mailTo
                  ? undefined
                  : "Bei dieser Anfrage steht keine E-Mail-Adresse."
              )}
              onChange={setTo}
            />
          )}
          {suggested !== undefined && (
            <TextField
              label={t("Neue Frist")}
              type="date"
              value={termDay}
              error={problem?.fields.termDay}
              onChange={setTermDay}
            />
          )}
        </div>
        <CheckField
          label={t(
            "Schon selbst geschickt, z. B. mit der Post: hier nur vermerken"
          )}
          checked={isByHand}
          onChange={setIsByHand}
        />
        <ProblemText>{t(problem?.message)}</ProblemText>
      </div>
    </Question>
  );
};

export default LetterForm;
