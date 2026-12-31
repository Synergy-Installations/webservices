"use client";

import { useGetPaymentsQuery } from "@com.synergy/frontend-backend-dashboard/api/payments";
import {
  LETTERS,
  openSum,
  PAYMENT_VIEWS,
  type PaymentRow,
  type PaymentView,
  rowsIn,
} from "@com.synergy/frontend-backend-dashboard/closing/payments";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { Landmark } from "lucide-react";
import { useState } from "react";
import { ActionButton, Choice, QueryState } from "../offers/fields";
import { FeatureGate } from "../platform/FeatureGate";
import { Card } from "../shared/page/Card";
import { linkClasses } from "../shared/page/classes";
import { PageShell } from "../shared/page/PageShell";
import { BankImport } from "./BankImport";
import { PaymentBadge } from "./PaymentBadge";
import { PaymentForm } from "./PaymentForm";
import { JobMoneyCard } from "./JobMoneyCard";
import { useT } from "../shared/language/useT";

const VIEWS = Object.keys(PAYMENT_VIEWS) as PaymentView[];
const EMPTY: Record<PaymentView, string> = {
  overdue: "Nichts ist überfällig.",
  open: "Alle Rechnungen sind bezahlt.",
  paid: "Noch keine bezahlte Rechnung.",
};
/** So many at once; more after a click. */
const STEP = 50;

const Row = ({ row, mayWrite }: { row: PaymentRow; mayWrite: boolean }) => {
  const t = useT();
  const [isEntering, setIsEntering] = useState(false);
  const { balance, next } = row;
  const isOpen = balance.openCents > 0;
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-60 text-sm">
          <Link
            href={`/dashboard/submits/${row.submitId}/abschluss?rechnung=${row.invoiceId}`}
            className={`break-words font-medium ${linkClasses}`}
          >
            {row.number} · {row.customer}
          </Link>
          <p className="break-words text-gray-600">{row.project}</p>
          <p className="break-words text-gray-600">
            {t(
              isOpen && balance.dueDay
                ? `Zu zahlen bis ${formatDay(balance.dueDay)}`
                : `Rechnung vom ${formatDay(row.issuedOn)}`
            )}
            {row.lastLetter &&
              row.lastLetter.kind !== "invoice" &&
              t(` · ${LETTERS[row.lastLetter.kind]} verschickt`)}
          </p>
          {balance.state === "overdue" && next?.isDue && (
            <p className="font-medium text-amber-900">
              {t(`Vorschlag: ${LETTERS[next.kind]} schicken`)}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-semibold text-gray-900">
            {formatCents(
              isOpen
                ? balance.openCents
                : balance.creditCents || balance.paidCents
            )}
          </span>
          <PaymentBadge state={balance.state} />
        </div>
      </div>
      {isEntering ? (
        <div className="mt-3">
          <PaymentForm
            submitId={row.submitId}
            invoiceId={row.invoiceId}
            balance={balance}
            onDone={() => setIsEntering(false)}
          />
        </div>
      ) : (
        mayWrite &&
        isOpen && (
          <ActionButton variant="flush" onClick={() => setIsEntering(true)}>
            {t("Zahlung eintragen")}
            <span className="sr-only">: {row.number}</span>
          </ActionButton>
        )
      )}
    </li>
  );
};

const Payments = () => {
  const t = useT();
  const query = useGetPaymentsQuery(undefined, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  const data = query.data?.data;
  const [chosen, setChosen] = useState<PaymentView | null>(null);
  const [shown, setShown] = useState(STEP);
  const [isImporting, setIsImporting] = useState(false);
  if (!data) {
    return (
      <QueryState
        query={query}
        failed={t("Die Zahlungen konnten nicht geladen werden.")}
      />
    );
  }
  if (isImporting) return <BankImport onClose={() => setIsImporting(false)} />;

  const of = Object.fromEntries(
    VIEWS.map((view) => [view, rowsIn(view, data.rows)])
  ) as Record<PaymentView, PaymentRow[]>;
  const view = chosen ?? (of.overdue.length ? "overdue" : "open");
  const rows = of[view];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-900">
          {t("Offen:")} <strong>{t(openSum(of.open))}</strong>
          {of.overdue.length > 0 && (
            <>
              {t(", davon überfällig:")}{" "}
              <strong>{t(openSum(of.overdue))}</strong>
            </>
          )}
        </p>
        {data.mayWrite && (
          <ActionButton
            icon={Landmark}
            variant={of.open.length ? "primary" : "secondary"}
            onClick={() => setIsImporting(true)}
          >
            {t("Kontoauszug einlesen")}
          </ActionButton>
        )}
      </div>
      <Card title={t("Rechnungen")}>
        <Choice
          label={t("Welche Rechnungen?")}
          options={
            Object.fromEntries(
              VIEWS.map((key) => [
                key,
                `${t(PAYMENT_VIEWS[key])} (${of[key].length})`,
              ])
            ) as Record<PaymentView, string>
          }
          value={view}
          onChange={(next) => {
            setChosen(next);
            setShown(STEP);
          }}
        />
        {rows.length ? (
          <ul className="mt-3 divide-y divide-gray-100">
            {rows.slice(0, shown).map((row) => (
              <Row key={row.invoiceId} row={row} mayWrite={data.mayWrite} />
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-gray-600">{t(EMPTY[view])}</p>
        )}
        {rows.length > shown && (
          <ActionButton
            className="mt-3"
            onClick={() => setShown((count) => count + STEP)}
          >
            {t("Mehr zeigen")}
          </ActionButton>
        )}
      </Card>
      {data.jobs.length > 0 && <JobMoneyCard rows={data.jobs} />}
    </div>
  );
};

/** „Zahlungen“: every released invoice, and what of it is still open. */
export const PaymentsPage = () => {
  const t = useT();
  return (
    <FeatureGate
      feature="paymentTracking"
      allowed={({ canSeePrices }) => canSeePrices}
    >
      <PageShell title={t("Zahlungen")}>
        <Payments />
      </PageShell>
    </FeatureGate>
  );
};

export default PaymentsPage;
