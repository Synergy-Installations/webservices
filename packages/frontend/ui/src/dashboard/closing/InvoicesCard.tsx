import { Receipt } from "lucide-react";
import { useState } from "react";
import {
  InvoicesView,
  useCreateInvoiceMutation,
} from "@com.synergy/frontend-backend-dashboard/api/invoice";
import type { AccountsView } from "@com.synergy/frontend-backend-dashboard/api/payments";
import {
  Invoice,
  invoiceName,
  invoiceTotals,
  isIssued,
  isLastInvoice,
  isValidInvoice,
} from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import {
  ActionButton,
  MoreMenu,
  ProblemText,
  Question,
  TextField,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { Card } from "../shared/page/Card";
import { StatusBadge } from "../shared/page/StatusBadge";
import { PaymentBadge } from "./PaymentBadge";
import { useT } from "../shared/language/useT";

export const InvoiceBadge = ({ invoice }: { invoice: Invoice }) => {
  const t = useT();
  return invoice.cancelledBy ? (
    <StatusBadge tone="warning">{t("Storniert")}</StatusBadge>
  ) : invoice.isImported ? (
    <StatusBadge>{t("Übernommen")}</StatusBadge>
  ) : isIssued(invoice) ? (
    <StatusBadge tone="success">{t("Freigegeben")}</StatusBadge>
  ) : (
    <StatusBadge>{t("Entwurf")}</StatusBadge>
  );
};

/** „Rechnungen“: what there is, and a new draft. */
export const InvoicesCard = ({
  submitId,
  data,
  accounts,
  undecided,
  onOpen,
}: {
  submitId: string;
  data: InvoicesView;
  /** Payments, while they are switched on. */
  accounts?: AccountsView;
  /** Deviations from the offer without a decision. */
  undecided: number;
  onOpen: (invoiceId: string) => void;
}) => {
  const t = useT();
  const { invoices, hasOffer, mayWrite } = data;
  const [create, { isLoading, error }] = useCreateInvoiceMutation();
  const [isAsking, setIsAsking] = useState(false);
  const [percent, setPercent] = useState("30");
  const isBilled = invoices.some(
    (invoice) => isValidInvoice(invoice) && isLastInvoice(invoice.content.kind)
  );

  const make = async (
    what: { from: "work" | "partial" } | { from: "advance"; percent: string }
  ) => {
    const result = await create({ submitId, ...what });
    const id = result.data?.data.openId;
    if (!id) return;
    setIsAsking(false);
    onOpen(id);
  };

  return (
    <Card title={t("Rechnungen")} icon={Receipt}>
      {invoices.length > 0 ? (
        <ul className="divide-y divide-gray-100">
          {invoices.map((invoice) => (
            <li
              key={invoice._id}
              className="flex min-h-[44px] flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"
            >
              <span className="min-w-0 flex-1 basis-52 text-sm">
                <span className="block break-words font-medium text-gray-900">
                  {invoiceName(invoice, t)}
                </span>
                <span className="block break-words text-gray-600">
                  {[
                    formatCents(invoiceTotals(invoice.content).due.grossCents),
                    invoice.issuedOn && formatDay(invoice.issuedOn),
                    invoice.cancelledBy &&
                      t(`Storno ${invoice.cancelledBy.number}`),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <span className="flex items-center gap-2">
                {accounts?.tracks &&
                accounts.accounts[invoice._id] &&
                isValidInvoice(invoice) ? (
                  <PaymentBadge
                    state={accounts.accounts[invoice._id].balance.state}
                  />
                ) : (
                  <InvoiceBadge invoice={invoice} />
                )}
                <ActionButton
                  variant="quiet"
                  onClick={() => onOpen(invoice._id)}
                >
                  {t("Öffnen")}
                  <span className="sr-only">: {invoiceName(invoice, t)}</span>
                </ActionButton>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-gray-600">
          {t("Noch keine Rechnung. An den Kunden geht nichts von selbst.")}
        </p>
      )}

      {mayWrite && !isBilled && (
        <div className="mt-4 space-y-3">
          {undecided > 0 && (
            <p className="text-sm text-gray-600">
              {t(
                "Für die Rechnung bitte zuerst oben jede Abweichung entscheiden."
              )}
            </p>
          )}
          {isAsking ? (
            <Question
              confirm={t("Entwurf anlegen")}
              isBusy={isLoading}
              onConfirm={() => make({ from: "advance", percent })}
              onCancel={() => setIsAsking(false)}
            >
              <TextField
                label={t("Anzahlung vom Angebotspreis")}
                numeric
                unit="%"
                value={percent}
                onChange={setPercent}
              />
            </Question>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <ActionButton
                variant="primary"
                className="max-sm:flex-1"
                isBusy={isLoading}
                disabled={undecided > 0}
                onClick={() => make({ from: "work" })}
              >
                {t("Rechnungsentwurf anlegen")}
              </ActionButton>
              {hasOffer && (
                <MoreMenu
                  about={t("Rechnungen")}
                  disabled={isLoading}
                  actions={[
                    {
                      label: t("Anzahlungsrechnung"),
                      onClick: () => setIsAsking(true),
                    },
                    {
                      label: t("Teilrechnung"),
                      onClick: () => make({ from: "partial" }),
                    },
                  ]}
                />
              )}
            </div>
          )}
          <ProblemText>{t(error && problemOf(error).message)}</ProblemText>
        </div>
      )}
    </Card>
  );
};

export default InvoicesCard;
