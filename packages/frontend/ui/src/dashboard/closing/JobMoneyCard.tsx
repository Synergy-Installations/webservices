"use client";

import { useState } from "react";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import {
  type JobMoney,
  jobMoneyState,
  openJobCents,
} from "@com.synergy/frontend-backend-dashboard/portal/jobMoney";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ActionButton } from "../offers/fields";
import { Card } from "../shared/page/Card";
import { linkClasses } from "../shared/page/classes";
import { StatusBadge } from "../shared/page/StatusBadge";
import { useViewer } from "../shared/viewer";
import { useT } from "../shared/language/useT";

/** So many at once; more after a click. */
const STEP = 20;

/**
 * Invoices for jobs of other companies. Only to read: that one is paid is
 * entered where it was paid.
 */
export const JobMoneyCard = ({ rows }: { rows: readonly JobMoney[] }) => {
  const t = useT();
  const [shown, setShown] = useState(STEP);
  const { viewer } = useViewer();
  return (
    <Card title={t("Für andere Firmen")}>
      <p className="text-sm text-gray-600">
        {t("Offen:")} <strong>{formatCents(openJobCents(rows))}</strong>
        {t(". Ob bezahlt ist, trägt die andere Firma ein.")}{" "}
        {viewer.hasJobs && (
          <Link href="/dashboard/auftraege" className={linkClasses}>
            {t("Zu den Aufträgen")}
          </Link>
        )}
      </p>
      <ul className="mt-3 divide-y divide-gray-100">
        {rows.slice(0, shown).map((row) => {
          const { name, tone } = jobMoneyState(row);
          return (
            <li
              key={row.invoiceId}
              className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3 text-sm"
            >
              <div className="min-w-0 flex-1 basis-60">
                <p className="break-words font-medium text-gray-900">
                  {row.name} · {row.customer}
                </p>
                <p className="break-words text-gray-600">{row.title}</p>
                <p className="text-gray-600">
                  {t(
                    row.paidOn
                      ? `Bezahlt am ${formatDay(row.paidOn)}`
                      : `Zu zahlen bis ${formatDay(row.dueDay)}`
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-semibold text-gray-900">
                  {formatCents(row.grossCents)}
                </span>
                <StatusBadge tone={tone}>{t(name)}</StatusBadge>
              </div>
            </li>
          );
        })}
      </ul>
      {rows.length > shown && (
        <ActionButton
          className="mt-3"
          onClick={() => setShown((count) => count + STEP)}
        >
          {t("Mehr zeigen")}
        </ActionButton>
      )}
    </Card>
  );
};

export default JobMoneyCard;
