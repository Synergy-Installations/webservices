"use client";

import { ExternalLink, HandCoins, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import {
  FUNDING_PRODUCTS,
  isExpired,
} from "@com.synergy/frontend-backend-dashboard/adviser/funding";
import {
  type StoredFunding,
  useGetFundingQuery,
} from "@com.synergy/frontend-backend-dashboard/api/funding";
import {
  formatDay,
  webHref,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { ActionButton, QueryState } from "../offers/fields";
import { FeatureGate } from "../platform/FeatureGate";
import { linkClasses } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { PageShell } from "../shared/page/PageShell";
import { StatusBadge } from "../shared/page/StatusBadge";
import { useT } from "../shared/language/useT";
import { FundingForm } from "./FundingForm";

const FundingRow = ({
  funding,
  isOffered,
  onEdit,
}: {
  funding: StoredFunding;
  /** Fits at least one of the „Leistungen“. */
  isOffered: boolean;
  onEdit: () => void;
}) => {
  const t = useT();
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words font-semibold text-gray-900">
            {funding.measure}
          </h2>
          <p className="break-words text-sm text-gray-600">
            {funding.agency} ·{" "}
            {funding.products.map((key) => t(FUNDING_PRODUCTS[key])).join(", ")}
          </p>
        </div>
        <ActionButton variant="quiet" icon={Pencil} onClick={onEdit}>
          <span className="max-sm:sr-only">{t("Ändern")}</span>
          <span className="sr-only">: {funding.measure}</span>
        </ActionButton>
      </div>
      <p className="mt-2 break-words text-sm text-gray-900">{funding.amount}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-gray-600">
        {isExpired(funding) ? (
          <StatusBadge tone="warning">{t("Abgelaufen")}</StatusBadge>
        ) : !isOffered ? (
          <StatusBadge>{t("Passt zu keiner Ihrer Leistungen")}</StatusBadge>
        ) : funding.released ? (
          <StatusBadge tone="success">{t("Auf der Website")}</StatusBadge>
        ) : (
          <StatusBadge>{t("Nicht freigegeben")}</StatusBadge>
        )}
        <span>
          {t(
            funding.validUntil
              ? `Bis ${formatDay(funding.validUntil)}`
              : "Ohne Frist"
          )}
        </span>
        <span>{t(`Stand ${formatDay(funding.asOf)}`)}</span>
        <a
          href={webHref(funding.link)}
          target="_blank"
          rel="noreferrer"
          className={`${linkClasses} inline-flex items-center gap-1.5`}
        >
          <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t("Quelle")}
        </a>
      </div>
    </div>
  );
};

const FundingList = () => {
  const t = useT();
  const query = useGetFundingQuery();
  const entries = query.data?.data;
  const offered = query.data?.offered;
  /** The id of the entry that is edited, or "new". */
  const [open, setOpen] = useState<string | null>(null);

  if (!entries) {
    return (
      <QueryState
        query={query}
        failed={t("Die Förderungen konnten nicht geladen werden.")}
      />
    );
  }
  if (open === "new") {
    return (
      <FundingForm
        funding={null}
        offered={offered}
        onClose={() => setOpen(null)}
      />
    );
  }
  const add = (
    <ActionButton variant="primary" icon={Plus} onClick={() => setOpen("new")}>
      {t("Förderung eintragen")}
    </ActionButton>
  );
  if (!entries.length) {
    return (
      <EmptyState
        icon={HandCoins}
        title={t("Noch keine Förderungen")}
        action={add}
      >
        {t(
          "Tragen Sie nur ein, was Sie bei der Förderstelle nachgesehen haben."
        )}
      </EmptyState>
    );
  }
  // Expired ones stay for the office, at the end.
  const sorted = [...entries].sort(
    (a, b) => Number(isExpired(a)) - Number(isExpired(b))
  );
  return (
    <>
      <div className="mb-4">{add}</div>
      <ul className="flex flex-col gap-3">
        {sorted.map((funding) => (
          <li key={funding._id}>
            {open === funding._id ? (
              <FundingForm
                funding={funding}
                offered={offered}
                onClose={() => setOpen(null)}
              />
            ) : (
              <FundingRow
                funding={funding}
                isOffered={
                  !offered ||
                  funding.products.some((product) => offered.includes(product))
                }
                onEdit={() => setOpen(funding._id)}
              />
            )}
          </li>
        ))}
      </ul>
    </>
  );
};

/** „Förderungen“: what the Berater on the website may mention. */
export const FundingPage = () => {
  const t = useT();
  return (
    <PageShell
      title={t("Förderungen")}
      intro={t(
        "Freigegebene Einträge zeigt der Energieberater auf der Website, ohne Gewähr und mit Stand."
      )}
    >
      <FeatureGate
        feature="fundingInfo"
        allowed={(access) => access.canManageOffers}
      >
        <FundingList />
      </FeatureGate>
    </PageShell>
  );
};

export default FundingPage;
