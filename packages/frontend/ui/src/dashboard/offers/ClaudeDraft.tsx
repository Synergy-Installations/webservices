"use client";

import { Sparkles } from "lucide-react";
import { useState } from "react";
import {
  useDraftOfferWithClaudeMutation,
  useGetDraftMessagesQuery,
} from "@com.synergy/frontend-backend-dashboard/api/offer";
import type { Offer } from "@com.synergy/frontend-backend-dashboard/offers/offer";
import { Card } from "../shared/page/Card";
import { ActionButton, CheckField, ProblemText, QueryState } from "./fields";
import { dayOf } from "./offerDisplay";
import { problemOf } from "./problem";
import { useT } from "../shared/language/useT";

const PREVIEW = 160;

/** „Mit Claude vorbereiten“: what Claude may read, then a draft. */
export const ClaudeDraft = ({
  submitId,
  onDone,
  onCancel,
}: {
  submitId: string;
  onDone: (offer: Offer) => void;
  onCancel: () => void;
}) => {
  const t = useT();
  const query = useGetDraftMessagesQuery({ submitId });
  const messages = query.data?.data;
  const [chosen, setChosen] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [ask, { isLoading }] = useDraftOfferWithClaudeMutation();

  const start = async () => {
    setProblem(null);
    const result = await ask({ submitId, messageIds: chosen });
    if ("error" in result) setProblem(problemOf(result.error).message);
    else onDone(result.data!.data);
  };

  return (
    <Card title={t("Angebot mit Claude vorbereiten")} icon={Sparkles} highlight>
      <div className="flex flex-col gap-4">
        <p className="max-w-prose text-sm text-gray-900">
          {t(
            "Claude liest die Angaben, den PV-Plan und die Notiz dieser Anfrage und schlägt Umfang, Artikel, Texte und offene Fragen vor. Die Preise rechnet das Programm. Name, Adresse, Telefon und E-Mail des Kunden werden vorher entfernt."
          )}
        </p>
        {messages ? (
          messages.length > 0 && (
            <fieldset>
              <legend className="text-sm font-semibold text-gray-900">
                {t("Auch diese Nachrichten lesen?")}
              </legend>
              <p className="text-sm text-gray-600">
                {t(
                  "Bitte nur wählen, was fürs Angebot wichtig ist. Namen von anderen Personen erkennt das Programm nicht."
                )}
              </p>
              <div className="mt-1 max-h-80 overflow-y-auto">
                {messages.map((message) => (
                  <CheckField
                    key={message._id}
                    label={
                      message.text.length > PREVIEW
                        ? `${message.text.slice(0, PREVIEW)} …`
                        : message.text
                    }
                    help={t(
                      `${message.fromOffice ? "Büro oder Partner" : "Kunde"}, ${dayOf(message.createdAt)}`
                    )}
                    checked={chosen.includes(message._id)}
                    onChange={(on) =>
                      setChosen((before) =>
                        on
                          ? [...before, message._id]
                          : before.filter((id) => id !== message._id)
                      )
                    }
                  />
                ))}
              </div>
            </fieldset>
          )
        ) : (
          <QueryState
            query={query}
            failed={t(
              "Die Nachrichten konnten nicht geladen werden. Es geht auch ohne sie."
            )}
          />
        )}
        <ProblemText>{t(problem)}</ProblemText>
        <div className="flex flex-wrap items-center gap-2">
          <ActionButton variant="primary" isBusy={isLoading} onClick={start}>
            {t("Entwurf schreiben lassen")}
          </ActionButton>
          <ActionButton variant="quiet" disabled={isLoading} onClick={onCancel}>
            {t("Abbrechen")}
          </ActionButton>
          <span role="status" className="text-sm text-gray-600">
            {isLoading && t("Das dauert bis zu einer halben Minute.")}
          </span>
        </div>
      </div>
    </Card>
  );
};

export default ClaudeDraft;
