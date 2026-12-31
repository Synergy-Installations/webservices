import {
  PAYMENT_STATE_NAMES,
  type PaymentState,
  type PaymentView,
} from "@com.synergy/frontend-backend-dashboard/billing/subscriptionRules";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { linkClasses } from "../shared/page/classes";
import { StatusBadge, type StatusTone } from "../shared/page/StatusBadge";
import { dayText } from "./texts";

const TONES: Record<PaymentState, StatusTone> = {
  open: "warning",
  paid: "success",
  void: "neutral",
};

/** Invoices, the latest first. `action`: what the operator can do with one. */
export const PaymentList = ({
  payments,
  action,
}: {
  payments: readonly PaymentView[];
  action?: (payment: PaymentView) => React.ReactNode;
}) => (
  <ul className="divide-y divide-gray-100">
    {payments.map((payment) => (
      <li key={payment.id} className="py-3 text-sm first:pt-0 last:pb-0">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <span className="min-w-0 break-words font-medium text-gray-900">
            {payment.text || "Rechnung"}
          </span>
          <StatusBadge tone={TONES[payment.state]}>
            {PAYMENT_STATE_NAMES[payment.state]}
          </StatusBadge>
        </div>
        <p className="mt-1 text-gray-600">
          {[
            dayText(payment.createdAt),
            payment.number,
            `${formatCents(payment.grossCents)}, davon ${formatCents(payment.taxCents)} USt.`,
            payment.state === "open" && payment.dueAt
              ? `zu zahlen bis ${dayText(payment.dueAt)}`
              : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {payment.url && (
          <a
            href={payment.url}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex min-h-[44px] items-center ${linkClasses}`}
          >
            {payment.state === "open" ? "Ansehen und bezahlen" : "Ansehen"}
            <span className="sr-only">
              : {payment.text} (öffnet in einem neuen Fenster)
            </span>
          </a>
        )}
        {action?.(payment)}
      </li>
    ))}
  </ul>
);

export default PaymentList;
