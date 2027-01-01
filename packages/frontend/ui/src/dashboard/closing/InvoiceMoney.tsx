"use client";

import {
  type AccountsView,
  useRemovePaymentMutation,
  useSendInvoiceMutation,
  useSendReminderMutation,
} from "@com.synergy/frontend-backend-dashboard/api/payments";
import {
  type Invoice,
  isValidInvoice,
} from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import {
  countOf,
  type InvoiceAccount,
  type InvoiceLetter,
  LETTERS,
  type Payment,
  PAYMENT_SOURCES,
} from "@com.synergy/frontend-backend-dashboard/closing/payments";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { Banknote, Send } from "lucide-react";
import { useState } from "react";
import {
  ActionButton,
  MoreMenu,
  ProblemText,
  Question,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { Card } from "../shared/page/Card";
import { DetailList } from "../shared/page/DetailList";
import { LetterForm } from "./LetterForm";
import { PaymentBadge } from "./PaymentBadge";
import { PaymentForm } from "./PaymentForm";
import { useT } from "../shared/language/useT";

const dayOf = (at: string) => formatDay(todayInVienna(new Date(at)));

const Letters = ({ letters }: { letters: readonly InvoiceLetter[] }) => {
  const t = useT();
  return (
    <ul className="space-y-1 text-sm text-gray-900 empty:hidden">
      {letters.map((letter) => (
        <li key={letter._id} className="break-words">
          {t(
            `${LETTERS[letter.kind]} am ${dayOf(letter.at)} ${letter.to ? `an ${letter.to}` : "ohne das Dashboard"}${letter.by ? ` (${letter.by})` : ""}`
          )}
          {letter.termDay && (
            <span className="text-gray-600">
              {t(`, Frist ${formatDay(letter.termDay)}`)}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
};

/** „Verschicken“: only after a click, and what went out before. */
const SendCard = ({
  invoice,
  account,
  view,
}: {
  invoice: Invoice;
  account: InvoiceAccount;
  view: AccountsView;
}) => {
  const t = useT();
  const [isAsking, setIsAsking] = useState(false);
  const [send, { isLoading }] = useSendInvoiceMutation();
  const seen = countOf(account, "invoice");
  return (
    <Card title={t("Verschicken")} icon={Send} highlight={!seen}>
      <div className="space-y-3">
        {seen ? (
          <Letters
            letters={account.letters.filter(({ kind }) => kind === "invoice")}
          />
        ) : (
          <p className="text-sm text-gray-600">
            {t("Diese Rechnung ist noch nicht verschickt.")}
          </p>
        )}
        {!view.maySend ? (
          <p className="text-sm text-gray-600">
            {t(
              "Verschicken darf nur, wer das Recht „Angebote, Rechnungen und Unterlagen freigeben“ hat."
            )}
          </p>
        ) : isAsking ? (
          <LetterForm
            kind="invoice"
            mailTo={view.mailTo}
            isBusy={isLoading}
            send={(letter) =>
              send({
                submitId: invoice.submitId,
                invoiceId: invoice._id,
                seen,
                ...letter,
              })
            }
            onClose={() => setIsAsking(false)}
          >
            {t(
              `${seen > 0 ? "Sie ist schon einmal hinausgegangen. " : ""}Die Rechnung geht als PDF an den Kunden. Den Text dazu ändern Sie unter „Einstellungen“ → „Texte“.`
            )}
          </LetterForm>
        ) : (
          <ActionButton
            variant={seen ? "secondary" : "primary"}
            className="max-sm:w-full"
            onClick={() => setIsAsking(true)}
          >
            {t(seen ? "Noch einmal schicken" : "An den Kunden schicken")}
          </ActionButton>
        )}
      </div>
    </Card>
  );
};

const PaymentEntry = ({
  payment,
  mayWrite,
  onRemove,
}: {
  payment: Payment;
  mayWrite: boolean;
  onRemove: () => void;
}) => {
  const t = useT();
  return (
    <li className="flex min-h-[44px] flex-wrap items-center justify-between gap-x-4 py-1.5 text-sm">
      <span className="min-w-0 flex-1 basis-52 break-words">
        <span className="font-medium text-gray-900">
          {formatCents(payment.cents)}
        </span>{" "}
        {t(`am ${formatDay(payment.day)}`)}
        <span className="block text-gray-600">
          {[payment.note || t(PAYMENT_SOURCES[payment.source]), payment.by]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </span>
      {mayWrite && (
        <ActionButton variant="quiet" onClick={onRemove}>
          {t("Löschen")}
          <span className="sr-only">
            {t(`: ${formatCents(payment.cents)} am ${formatDay(payment.day)}`)}
          </span>
        </ActionButton>
      )}
    </li>
  );
};

/** „Zahlungen“: what is open, what arrived, and the next letter. */
const PaymentsCard = ({
  invoice,
  account,
  view,
}: {
  invoice: Invoice;
  account: InvoiceAccount;
  view: AccountsView;
}) => {
  const t = useT();
  const { balance, payments, next } = account;
  const [asking, setAsking] = useState<"payment" | "letter" | null>(null);
  const [removing, setRemoving] = useState<Payment | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [remind, reminding] = useSendReminderMutation();
  const [remove, { isLoading: isRemoving }] = useRemovePaymentMutation();
  const key = { submitId: invoice.submitId, invoiceId: invoice._id };
  const isOverdue = balance.state === "overdue";
  const letters = account.letters.filter(({ kind }) => kind !== "invoice");
  const mayRemind = view.maySend && isOverdue && !!next;

  return (
    <Card
      title={t("Zahlungen")}
      icon={Banknote}
      highlight={isOverdue}
      action={
        <span className="flex items-center gap-2">
          <PaymentBadge state={balance.state} />
          {mayRemind && !next.isDue && (
            <MoreMenu
              about={t("dieser Rechnung")}
              actions={[
                {
                  label: t(`${LETTERS[next.kind]} schon jetzt`),
                  onClick: () => setAsking("letter"),
                },
              ]}
            />
          )}
        </span>
      }
    >
      <div className="space-y-4">
        <DetailList
          rows={[
            {
              label: t("Noch offen"),
              value: (
                <span className="text-lg font-semibold">
                  {formatCents(balance.openCents)}
                </span>
              ),
            },
            ...(balance.creditCents
              ? [
                  {
                    label: t("Zu viel bezahlt"),
                    value: t(
                      `${formatCents(balance.creditCents)}, bitte zurückzahlen oder klären`
                    ),
                  },
                ]
              : []),
            ...(balance.chargeCents
              ? [
                  {
                    label: t("Davon Mahnspesen"),
                    value: formatCents(balance.chargeCents),
                  },
                ]
              : []),
            ...(balance.dueDay
              ? [
                  {
                    label: t("Zu zahlen bis"),
                    value: formatDay(balance.dueDay),
                  },
                ]
              : []),
          ]}
        />
        {payments.length > 0 && (
          <ul className="divide-y divide-gray-100 border-t border-gray-100">
            {payments.map((payment) => (
              <PaymentEntry
                key={payment._id}
                payment={payment}
                mayWrite={view.mayWrite}
                onRemove={() => {
                  setProblem(null);
                  setRemoving(payment);
                }}
              />
            ))}
          </ul>
        )}
        {removing && (
          <Question
            confirm={t("Zahlung löschen")}
            variant="danger"
            isBusy={isRemoving}
            onConfirm={async () => {
              const result = await remove({ ...key, paymentId: removing._id });
              if (result.error) setProblem(problemOf(result.error).message);
              else setRemoving(null);
            }}
            onCancel={() => setRemoving(null)}
          >
            {t(
              `Die Zahlung über ${formatCents(removing.cents)} vom ${formatDay(removing.day)} löschen? Der Betrag ist dann wieder offen.`
            )}
          </Question>
        )}
        <Letters letters={letters} />
        {isOverdue && !next && (
          <p className="text-sm text-gray-900">
            {t(
              "Alle Mahnungen sind verschickt. Bitte überlegen Sie, wie es weitergeht."
            )}
          </p>
        )}
        {isOverdue && next && !next.isDue && (
          <p className="text-sm text-gray-600">
            {t(`${LETTERS[next.kind]}: Vorschlag ab ${formatDay(next.from)}.`)}
          </p>
        )}
        {asking === "payment" && (
          <PaymentForm
            {...key}
            balance={balance}
            onDone={() => setAsking(null)}
          />
        )}
        {asking === "letter" && next && (
          <LetterForm
            kind={next.kind}
            mailTo={view.mailTo}
            termDay={next.termDay}
            isBusy={reminding.isLoading}
            send={(letter) => remind({ ...key, kind: next.kind, ...letter })}
            onClose={() => setAsking(null)}
          >
            {t(
              `Offen sind ${formatCents(balance.openCents)}.${next.chargeCents > 0 ? ` Dazu kommen ${formatCents(next.chargeCents)} Mahnspesen.` : ""}${invoice.isImported ? "" : " Das PDF der Rechnung ist dabei."}`
            )}
          </LetterForm>
        )}
        <ProblemText>{t(problem)}</ProblemText>
        {!asking && !removing && (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {mayRemind && next.isDue && (
              <ActionButton
                variant="primary"
                onClick={() => setAsking("letter")}
              >
                {t(`${LETTERS[next.kind]} schicken`)}
              </ActionButton>
            )}
            {view.mayWrite && (
              <ActionButton
                variant={
                  balance.openCents && !(mayRemind && next.isDue)
                    ? "primary"
                    : "secondary"
                }
                onClick={() => setAsking("payment")}
              >
                {t("Zahlung eintragen")}
              </ActionButton>
            )}
          </div>
        )}
      </div>
    </Card>
  );
};

/** Below a released invoice: sending it, and the money for it. */
export const InvoiceMoney = ({
  invoice,
  view,
}: {
  invoice: Invoice;
  view: AccountsView;
}) => {
  const account = view.accounts[invoice._id];
  if (!account) return null;
  const common = { invoice, account, view };
  const isValid = isValidInvoice(invoice);
  return (
    <>
      {view.sends && isValid && !invoice.isImported && <SendCard {...common} />}
      {view.tracks && (isValid || account.payments.length > 0) && (
        <PaymentsCard {...common} />
      )}
    </>
  );
};

export default InvoiceMoney;
