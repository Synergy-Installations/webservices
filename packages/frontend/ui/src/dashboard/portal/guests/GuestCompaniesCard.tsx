"use client";

import { Handshake } from "lucide-react";
import { useState } from "react";
import { useGetGuestsQuery } from "@com.synergy/frontend-backend-dashboard/api/guestCompanies";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { ActionButton, QueryState } from "../../offers/fields";
import { Card } from "../../shared/page/Card";
import { GuestRow } from "./GuestRow";
import { OfferForm } from "./OfferForm";
import { useT } from "../../shared/language/useT";

/** „Subfirmen“ of a project, for whoever may let people into it. */
export const GuestCompaniesCard = ({ submitId }: { submitId: string }) => {
  const t = useT();
  const { isOn } = useFeatures();
  const isActive = isOn("guestCompanies");
  const query = useGetGuestsQuery(submitId);
  const [isOffering, setIsOffering] = useState(false);
  const [message, setMessage] = useState("");
  const jobs = query.data?.data ?? [];
  // Off, but something still runs: it can be ended here.
  if (!isActive && !jobs.length) return null;

  return (
    <Card
      title={t(
        jobs.some(({ kind }) => kind === "customer")
          ? "Andere Firmen"
          : "Subfirmen"
      )}
      icon={Handshake}
      className="mt-4"
    >
      {!query.data ? (
        <QueryState
          query={query}
          failed={t("Die Subfirmen konnten nicht geladen werden.")}
        />
      ) : (
        <>
          {!jobs.length && !isOffering && (
            <p className="text-sm text-gray-600">
              {t(
                "Geben Sie eine Arbeit an eine andere Firma weiter. Deren Leute sehen nur dieses Projekt und nie Ihre Preise."
              )}
            </p>
          )}
          {jobs.length > 0 && (
            <ul className="divide-y divide-gray-200">
              {jobs.map((job) => (
                <GuestRow key={job.id} submitId={submitId} job={job} />
              ))}
            </ul>
          )}
          <p role="status" className="text-sm text-gray-900">
            {message && <span className="mt-3 block">{t(message)}</span>}
          </p>
          {isActive &&
            (isOffering ? (
              <div className="mt-4 border-t border-gray-200 pt-4">
                <OfferForm
                  submitId={submitId}
                  onCancel={() => setIsOffering(false)}
                  onDone={(mailSent) => {
                    setIsOffering(false);
                    setMessage(
                      mailSent
                        ? "Der Auftrag ist angeboten, die Firma hat eine E-Mail bekommen."
                        : "Der Auftrag ist angeboten, aber die E-Mail ging nicht hinaus. Bitte geben Sie der Firma selbst Bescheid."
                    );
                  }}
                />
              </div>
            ) : (
              <div className="mt-4">
                <ActionButton
                  onClick={() => {
                    setMessage("");
                    setIsOffering(true);
                  }}
                >
                  {t("Subfirma einladen")}
                </ActionButton>
              </div>
            ))}
        </>
      )}
    </Card>
  );
};

export default GuestCompaniesCard;
