"use client";

import { ReceiptText } from "lucide-react";
import { useMemo, useState } from "react";
import { useGetOffersQuery } from "@com.synergy/frontend-backend-dashboard/api/offer";
import {
  ATTENTION,
  isOpenStatus,
  OFFER_KINDS,
  OFFER_STATUS,
} from "@com.synergy/frontend-backend-dashboard/offers/offer";
import type { OfferSummary } from "@com.synergy/frontend-backend-dashboard/offers/offerSummary";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { FeatureGate } from "../platform/FeatureGate";
import { EmptyState } from "../shared/page/EmptyState";
import { PageShell } from "../shared/page/PageShell";
import { StatusBadge } from "../shared/page/StatusBadge";
import { focusRing } from "../shared/page/classes";
import { Choice, QueryState, TextField } from "./fields";
import { OFFER_TONES } from "./offerDisplay";
import { useT } from "../shared/language/useT";

const FILTERS = {
  open: "Offen",
  attention: "Zu tun",
  all: "Alle",
} as const;
type Filter = keyof typeof FILTERS;

const isShown: Record<Filter, (offer: OfferSummary) => boolean> = {
  open: ({ status }) => isOpenStatus(status),
  attention: ({ attention }) => attention.length > 0,
  all: () => true,
};

/** „Angebote“: all open offers. */
export const OffersPage = () => {
  const t = useT();
  return (
    <PageShell title={t("Angebote")}>
      <FeatureGate feature="offers" allowed={(access) => access.canSeePrices}>
        <OffersList />
      </FeatureGate>
    </PageShell>
  );
};

const OffersList = () => {
  const t = useT();
  const query = useGetOffersQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  const offers = query.data?.data;
  const [filter, setFilter] = useState<Filter>("open");
  const [search, setSearch] = useState("");
  const shown = useMemo(() => {
    const words = search.trim().toLowerCase();
    return (offers ?? []).filter(
      (offer) =>
        isShown[filter](offer) &&
        (!words ||
          `${offer.number ?? ""} ${offer.project} ${offer.title}`
            .toLowerCase()
            .includes(words))
    );
  }, [offers, filter, search]);

  if (!offers) {
    return (
      <QueryState
        query={query}
        failed={t("Die Angebote konnten nicht geladen werden.")}
      />
    );
  }
  if (!offers.length) {
    return (
      <EmptyState icon={ReceiptText} title={t("Noch keine Angebote")}>
        {t("Ein Angebot legen Sie in der Anfrage an, unter „Angebot“.")}
      </EmptyState>
    );
  }
  const labels = Object.fromEntries(
    (Object.keys(FILTERS) as Filter[]).map((key) => [
      key,
      `${t(FILTERS[key])} (${offers.filter(isShown[key]).length})`,
    ])
  ) as Record<Filter, string>;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <Choice
          label={t("Welche Angebote?")}
          options={labels}
          value={filter}
          onChange={setFilter}
        />
        <TextField
          label={t("Suchen")}
          hideLabel
          type="search"
          placeholder={t("Nummer, Kunde oder Titel")}
          className="w-full sm:w-72"
          value={search}
          onChange={setSearch}
        />
      </div>
      {shown.length ? (
        <ul className="flex flex-col gap-2">
          {shown.map((offer) => (
            <li key={offer._id}>
              <Link
                href={`/dashboard/submits/${offer.submitId}/angebot`}
                className={`block rounded-xl border border-gray-200 bg-white p-4 shadow-sm hover:border-gray-400 ${focusRing}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="break-words font-semibold text-gray-900">
                      {offer.project}
                    </p>
                    <p className="break-words text-sm text-gray-600">
                      {[
                        offer.number ?? t("Noch ohne Nummer"),
                        offer.version > 1 && t(`Fassung ${offer.version}`),
                        t(OFFER_KINDS[offer.kind]),
                        offer.title,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <p className="shrink-0 font-semibold text-gray-900">
                    {formatCents(offer.totals.grossCents)}
                  </p>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <StatusBadge tone={OFFER_TONES[offer.status]}>
                    {t(OFFER_STATUS[offer.status])}
                  </StatusBadge>
                  {isOpenStatus(offer.status) && (
                    <span className="text-gray-600">
                      {t(`gültig bis ${formatDay(offer.validUntil)}`)}
                    </span>
                  )}
                  {offer.attention.length > 0 && (
                    <span className="text-amber-900">
                      {offer.attention
                        .map((entry) => t(ATTENTION[entry]))
                        .join(" · ")}
                    </span>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={t("Hier ist gerade nichts.")}>
          {t(
            filter === "attention"
              ? "Bei keinem Angebot ist etwas zu tun."
              : "Bitte Suche oder Auswahl ändern."
          )}
        </EmptyState>
      )}
    </>
  );
};

export default OffersPage;
