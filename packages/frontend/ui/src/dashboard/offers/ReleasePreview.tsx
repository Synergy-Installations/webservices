"use client";

import { ArrowLeft, Download, Send } from "lucide-react";
import { useState } from "react";
import {
  OfficeOffers,
  useRunOfferActionMutation,
} from "@com.synergy/frontend-backend-dashboard/api/offer";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { offerForCustomer } from "@com.synergy/frontend-backend-dashboard/offers/customerView";
import {
  Offer,
  releaseProblems,
} from "@com.synergy/frontend-backend-dashboard/offers/offer";
import { offerFilename } from "@com.synergy/frontend-backend-dashboard/offers/offerPdf";
import { Card } from "../shared/page/Card";
import { ActionButton, Hint, ProblemText } from "./fields";
import { OfferView } from "./OfferView";
import { problemOf } from "./problem";
import { useOfferPdf } from "./useOfferPdf";
import { useT } from "../shared/language/useT";

/**
 * „Ansehen und freigeben“: exactly what the customer will see, and only then
 * the button. After that the offer can no longer be changed.
 */
export const ReleasePreview = ({
  submitId,
  offer,
  data,
  onBack,
  onDone,
}: {
  submitId: string;
  offer: Offer;
  data: OfficeOffers;
  onBack: () => void;
  /** With what is left to do, if anything. */
  onDone: (problem: string | null) => void;
}) => {
  const t = useT();
  const { canRelease } = useAccess();
  const [run, { isLoading, originalArgs }] = useRunOfferActionMutation();
  const [problem, setProblem] = useState<string | null>(null);
  const pdf = useOfferPdf(submitId);
  const problems = releaseProblems(offer.content);
  const { customerEmail, acceptOnline, companyMissing } = data;
  const view = offerForCustomer(
    // As it will be once it is released.
    { ...offer, release: { ...offer.release, state: "released" } },
    { acceptOnline }
  );

  const release = async (send: boolean) => {
    setProblem(null);
    const result = await run({
      submitId,
      offerId: offer._id,
      action: "release",
      revision: offer.revision,
      send,
    });
    if ("error" in result) setProblem(problemOf(result.error).message);
    else onDone(result.data!.data.problem);
  };
  const isSending =
    !!originalArgs && "send" in originalArgs && originalArgs.send;

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div>
        <ActionButton
          variant="flush"
          icon={ArrowLeft}
          disabled={isLoading}
          onClick={onBack}
        >
          {t("Weiter bearbeiten")}
        </ActionButton>
      </div>
      <p className="text-sm text-gray-600">
        {t(
          `Genau das sieht der Kunde.${!offer.number ? " Die Nummer kommt bei der Freigabe dazu." : ""}`
        )}
      </p>
      <section
        aria-label={t("Vorschau")}
        className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-6"
      >
        <OfferView offer={view} />
        {view.canAnswer && (
          <p className="mt-6 border-t border-gray-200 pt-4 text-sm text-gray-600">
            {t("Darunter stehen für den Kunden „Annehmen“ und „Ablehnen“.")}
          </p>
        )}
      </section>

      <Card title={t("Freigeben")} highlight>
        <div className="flex flex-col gap-4">
          {problems.length > 0 && (
            <Hint title={t("Vorher noch zu tun")}>
              <ul className="ml-5 list-disc">
                {problems.map((text) => (
                  <li key={text}>{t(text)}</li>
                ))}
              </ul>
            </Hint>
          )}
          {companyMissing && (
            <Hint>
              {t(
                "Die Firmendaten sind noch leer. Dem PDF fehlen Name, Adresse und Bankverbindung. Ein Administrator trägt sie unter „Einstellungen“ ein."
              )}
            </Hint>
          )}
          <p className="text-sm text-gray-900">
            {t(
              customerEmail
                ? `Der Kunde bekommt eine E-Mail an ${customerEmail} mit dem Link zum Angebot. Danach lässt es sich nicht mehr ändern, nur mit einer neuen Fassung.`
                : "Bei dieser Anfrage gibt es keine E-Mail-Adresse. Geben Sie das Angebot frei, speichern Sie das PDF und schicken Sie es selbst."
            )}
          </p>
          {!canRelease && (
            <Hint>
              {t(
                "Freigeben darf nur, wer das Recht „Angebote, Rechnungen und Unterlagen freigeben“ hat. Der Entwurf ist gespeichert."
              )}
            </Hint>
          )}
          <ProblemText>{t(problem ?? pdf.problem)}</ProblemText>
          <div className="flex flex-wrap gap-2">
            {canRelease && (
              <>
                {customerEmail && (
                  <ActionButton
                    variant="primary"
                    icon={Send}
                    disabled={problems.length > 0 || isLoading}
                    isBusy={isLoading && isSending}
                    onClick={() => release(true)}
                  >
                    {t("Freigeben und senden")}
                  </ActionButton>
                )}
                <ActionButton
                  variant={customerEmail ? "secondary" : "primary"}
                  disabled={problems.length > 0 || isLoading}
                  isBusy={isLoading && !isSending}
                  onClick={() => release(false)}
                >
                  {t("Nur freigeben")}
                </ActionButton>
              </>
            )}
            <ActionButton
              variant="quiet"
              icon={Download}
              isBusy={pdf.isBusy}
              onClick={() =>
                pdf.open(
                  offer._id,
                  offerFilename({
                    number: offer.number,
                    version: offer.release.version,
                  })
                )
              }
            >
              {t("PDF ansehen")}
            </ActionButton>
          </div>
        </div>
      </Card>
    </div>
  );
};

export default ReleasePreview;
