"use client";

import { useState } from "react";
import {
  useGetSimulationQuery,
  useSimulateMutation,
} from "@com.synergy/frontend-backend-dashboard/api/billing";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ActionButton, ProblemText, QueryState } from "../offers/fields";
import { problemOf } from "../offers/problem";
import { Card } from "../shared/page/Card";
import { EmptyState } from "../shared/page/EmptyState";
import { buttonClasses } from "../shared/page/classes";
import { PageShell } from "../shared/page/PageShell";
import { TestModeNotice } from "./TestModeNotice";
import { dayText } from "./texts";
import { useT } from "../shared/language/useT";

const JUMPS = { "1 Tag": 1, "7 Tage": 7, "1 Monat": 31, "1 Jahr": 366 };
const PLAN_PAGE = "/dashboard/einstellungen/abo";

/**
 * Stands in for the page of Stripe while developing: a payment works or not,
 * and time goes by. The route behind it only exists where the pretended
 * service runs.
 */
export const SimulatedPaymentPage = () => {
  const t = useT();
  const query = useGetSimulationQuery();
  const [simulate, { isLoading, error }] = useSimulateMutation();
  const [note, setNote] = useState("");
  const view = query.data?.data;

  const run = async (
    body: { works: boolean } | { days: number },
    text: string
  ) => {
    setNote("");
    const wasCheckout = view?.open?.kind === "checkout";
    const result = await simulate(body);
    if ("error" in result) return;
    if (wasCheckout && "works" in body && body.works && view) {
      window.location.assign(view.successUrl);
      return;
    }
    setNote(text);
  };

  return (
    <PageShell title={t("Bezahlen (nur gespielt)")}>
      <TestModeNotice mode="simulated" />
      {!view ? (
        query.data ? (
          <EmptyState
            title={t("Noch nichts bestellt.")}
            action={
              <Link href={PLAN_PAGE} className={buttonClasses("primary")}>
                {t("Zum Abo")}
              </Link>
            }
          />
        ) : (
          <QueryState
            query={query}
            failed={t("Diese Seite gibt es nur beim Entwickeln.")}
          />
        )
      ) : (
        <div className="flex flex-col gap-4">
          <Card
            title={t(
              view.open
                ? `Zu bezahlen: ${formatCents(view.open.trialDays ? 0 : view.open.grossCents)}`
                : "Nichts offen"
            )}
            highlight
          >
            <p className="mb-3 text-sm text-gray-600">
              {t(
                `${view.open?.trialDays ? `Probezeit ${view.open.trialDays} Tage, danach ${formatCents(view.open.grossCents)}. ` : ""}Was Sie hier wählen, gilt auch für die nächsten Zahlungen. Zuletzt: Zahlungen ${view.paymentsWork ? "gelingen" : "schlagen fehl"}.`
              )}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <ActionButton
                variant="primary"
                isBusy={isLoading}
                onClick={() => run({ works: true }, t("Zahlungen gelingen."))}
              >
                {t("Zahlung gelingt")}
              </ActionButton>
              <ActionButton
                variant="danger"
                disabled={isLoading}
                onClick={() =>
                  run({ works: false }, t("Zahlungen schlagen jetzt fehl."))
                }
              >
                {t("Zahlung schlägt fehl")}
              </ActionButton>
            </div>
          </Card>
          {view.hasSubscription && (
            <Card title={t(`Heute ist der ${dayText(view.today)}`)}>
              <p className="mb-3 text-sm text-gray-600">
                {t(
                  "Nur für dieses Abo. E-Mails und „nur lesen“ kommen, sobald jemand die Seite „Abo“ öffnet oder der tägliche Lauf an der Reihe ist."
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(JUMPS).map(([label, days]) => (
                  <ActionButton
                    key={label}
                    disabled={isLoading}
                    onClick={() => run({ days }, t(`${label} später.`))}
                  >
                    {t(`${label} weiter`)}
                  </ActionButton>
                ))}
              </div>
            </Card>
          )}
          <p role="status" className="text-sm font-medium text-green-800">
            {t(note)}
          </p>
          <ProblemText>{t(error && problemOf(error).message)}</ProblemText>
          <div>
            <Link href={PLAN_PAGE} className={buttonClasses()}>
              {t("Zum Abo")}
            </Link>
          </div>
        </div>
      )}
    </PageShell>
  );
};

export default SimulatedPaymentPage;
