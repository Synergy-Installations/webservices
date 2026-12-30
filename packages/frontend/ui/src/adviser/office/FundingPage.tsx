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
import { ActionButton, QueryState } from "../../dashboard/offers/fields";
import { FeatureGate } from "../../dashboard/platform/FeatureGate";
import { linkClasses } from "../../dashboard/shared/page/classes";
import { EmptyState } from "../../dashboard/shared/page/EmptyState";
import { PageShell } from "../../dashboard/shared/page/PageShell";
import { StatusBadge } from "../../dashboard/shared/page/StatusBadge";
import { FundingForm } from "./FundingForm";

const FundingRow = ({
  funding,
  onEdit,
}: {
  funding: StoredFunding;
  onEdit: () => void;
}) => (
  <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="break-words font-semibold text-gray-900">
          {funding.measure}
        </h2>
        <p className="break-words text-sm text-gray-600">
          {funding.agency} ·{" "}
          {funding.products.map((key) => FUNDING_PRODUCTS[key]).join(", ")}
        </p>
      </div>
      <ActionButton variant="quiet" icon={Pencil} onClick={onEdit}>
        <span className="max-sm:sr-only">Ändern</span>
        <span className="sr-only"> von {funding.measure}</span>
      </ActionButton>
    </div>
    <p className="mt-2 break-words text-sm text-gray-900">{funding.amount}</p>
    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-gray-600">
      {isExpired(funding) ? (
        <StatusBadge tone="warning">Abgelaufen</StatusBadge>
      ) : funding.released ? (
        <StatusBadge tone="success">Auf der Website</StatusBadge>
      ) : (
        <StatusBadge>Nicht freigegeben</StatusBadge>
      )}
      <span>
        {funding.validUntil
          ? `Bis ${formatDay(funding.validUntil)}`
          : "Ohne Frist"}
      </span>
      <span>Stand {formatDay(funding.asOf)}</span>
      <a
        href={webHref(funding.link)}
        target="_blank"
        rel="noreferrer"
        className={`${linkClasses} inline-flex items-center gap-1.5`}
      >
        <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
        Quelle
      </a>
    </div>
  </div>
);

const FundingList = () => {
  const query = useGetFundingQuery();
  const entries = query.data?.data;
  /** The id of the entry that is edited, or "new". */
  const [open, setOpen] = useState<string | null>(null);

  if (!entries) {
    return (
      <QueryState
        query={query}
        failed="Die Förderungen konnten nicht geladen werden."
      />
    );
  }
  if (open === "new") {
    return <FundingForm funding={null} onClose={() => setOpen(null)} />;
  }
  const add = (
    <ActionButton variant="primary" icon={Plus} onClick={() => setOpen("new")}>
      Förderung eintragen
    </ActionButton>
  );
  if (!entries.length) {
    return (
      <EmptyState icon={HandCoins} title="Noch keine Förderungen" action={add}>
        Tragen Sie nur ein, was Sie bei der Förderstelle nachgesehen haben.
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
              <FundingForm funding={funding} onClose={() => setOpen(null)} />
            ) : (
              <FundingRow
                funding={funding}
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
export const FundingPage = () => (
  <PageShell
    title="Förderungen"
    intro="Freigegebene Einträge zeigt der Energieberater auf der Website, ohne Gewähr und mit Stand."
  >
    <FeatureGate
      feature="fundingInfo"
      allowed={(access) => access.canManageOffers}
    >
      <FundingList />
    </FeatureGate>
  </PageShell>
);

export default FundingPage;
