"use client";

import { Check, Download, ReceiptText } from "lucide-react";
import { useState } from "react";
import type { CustomerOffers as Offers } from "@com.synergy/frontend-backend-dashboard/api/offer";
import type { CustomerOffer } from "@com.synergy/frontend-backend-dashboard/offers/customerView";
import { offerFilename } from "@com.synergy/frontend-backend-dashboard/offers/offerPdf";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { EmptyState } from "../shared/page/EmptyState";
import { linkClasses } from "../shared/page/classes";
import { AnswerForm } from "./AnswerForm";
import { ActionButton, ProblemText } from "./fields";
import { OfferView } from "./OfferView";
import { useOfferPdf } from "./useOfferPdf";
import { useT } from "../shared/language/useT";

/** Tab „Angebot“ as the customer sees it. */
export const CustomerOffers = ({
  submitId,
  data: { offers, gone },
}: {
  submitId: string;
  data: Offers;
}) => {
  const t = useT();
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      {!offers.length && (
        <EmptyState icon={ReceiptText} title={t("Noch kein Angebot")}>
          {t(
            gone.length
              ? "Wir überarbeiten Ihr Angebot. Sie bekommen eine E-Mail, sobald das neue da ist."
              : "Sobald Ihr Angebot fertig ist, bekommen Sie eine E-Mail. Dann steht es hier."
          )}
        </EmptyState>
      )}
      {offers.map((offer) => (
        <OneOffer key={offer._id} submitId={submitId} offer={offer} />
      ))}
      {gone.length > 0 && offers.length > 0 && (
        <p className="text-sm text-gray-600">
          {t(
            `Nicht mehr gültig: ${gone
              .map(({ number, version }) =>
                t(
                  `Angebot ${number ?? ""}${version > 1 ? `, Fassung ${version}` : ""}`
                )
              )
              .join("; ")}.`
          )}
        </p>
      )}
    </div>
  );
};

const OneOffer = ({
  submitId,
  offer,
}: {
  submitId: string;
  offer: CustomerOffer;
}) => {
  const t = useT();
  const pdf = useOfferPdf(submitId);
  const [answering, setAnswering] = useState<boolean | null>(null);
  const day = offer.answer
    ? formatDay(todayInVienna(new Date(offer.answer.at)))
    : "";
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-6">
      {offer.answer && (
        <p
          className={`mb-5 flex items-start gap-2 rounded-lg p-3 text-sm font-medium ${
            offer.answer.accepted
              ? "bg-green-50 text-green-900"
              : "bg-gray-100 text-gray-900"
          }`}
        >
          {offer.answer.accepted && (
            <Check className="h-5 w-5 shrink-0" aria-hidden="true" />
          )}
          {t(
            offer.answer.accepted
              ? `Angenommen von ${offer.answer.name} am ${day}. Wir melden uns mit den nächsten Schritten.`
              : `Abgelehnt von ${offer.answer.name} am ${day}.`
          )}
        </p>
      )}
      {offer.status === "expired" && (
        <p className="mb-5 rounded-lg bg-amber-50 p-3 text-sm font-medium text-gray-900">
          {t(
            "Dieses Angebot ist abgelaufen. Möchten Sie es noch, schreiben Sie uns unter „Nachrichten“."
          )}
        </p>
      )}
      <OfferView offer={offer} />
      <div className="mt-6 flex flex-col gap-4 border-t border-gray-200 pt-4">
        {offer.canAnswer && answering === null && (
          <>
            <div className="flex flex-col gap-2 sm:flex-row">
              <ActionButton
                variant="primary"
                onClick={() => setAnswering(true)}
              >
                {t("Annehmen")}
              </ActionButton>
              <ActionButton onClick={() => setAnswering(false)}>
                {t("Ablehnen")}
              </ActionButton>
            </div>
            <p className="text-sm text-gray-600">
              {t(
                "Mit „Annehmen“ kommt ein Auftrag zustande. Vorher fragen wir noch einmal nach."
              )}
            </p>
          </>
        )}
        {offer.canAnswer && answering !== null && (
          <AnswerForm
            key={String(answering)}
            submitId={submitId}
            offerId={offer._id}
            version={offer.version}
            accepted={answering}
            online
            total={formatCents(offer.totals.grossCents)}
            onClose={() => setAnswering(null)}
          />
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <ActionButton
            icon={Download}
            isBusy={pdf.isBusy}
            onClick={() => pdf.open(offer._id, offerFilename(offer))}
          >
            {t("Als PDF speichern")}
          </ActionButton>
          <Link
            href={`/dashboard/submits/${submitId}/chats`}
            className={`${linkClasses} text-sm`}
          >
            {t("Frage zum Angebot stellen")}
          </Link>
        </div>
        <ProblemText>{t(pdf.problem)}</ProblemText>
      </div>
    </section>
  );
};

export default CustomerOffers;
