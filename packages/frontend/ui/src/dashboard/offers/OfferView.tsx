"use client";

import {
  OFFER_GROUPS,
  OfferGroup,
  UNITS,
} from "@com.synergy/frontend-backend-dashboard/material/groups";
import type {
  CustomerLine,
  CustomerOffer,
} from "@com.synergy/frontend-backend-dashboard/offers/customerView";
import { OFFER_TEXTS } from "@com.synergy/frontend-backend-dashboard/offers/offer";
import {
  formatQuantity,
  kindNote,
} from "@com.synergy/frontend-backend-dashboard/offers/offerPdf";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { PartHeading, serviceName, TotalsList } from "./CalculationResult";
import { useT } from "../shared/language/useT";

const Text = ({ title, text }: { title: string; text: string }) =>
  text.trim() ? (
    <div>
      <h3 className="mb-1 font-semibold text-gray-900">{title}</h3>
      <p className="whitespace-pre-line break-words text-gray-900">{text}</p>
    </div>
  ) : null;

const Lines = ({ lines }: { lines: readonly CustomerLine[] }) => {
  const t = useT();
  return (
    <ul className="divide-y divide-gray-100">
      {lines.map((line) => (
        <li
          key={line.id}
          className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2"
        >
          <div className="min-w-0 flex-1 basis-44">
            <p className="break-words text-gray-900">{line.description}</p>
            {line.type && (
              <p className="break-words text-sm text-gray-600">{line.type}</p>
            )}
          </div>
          <div className="shrink-0 text-right">
            <p className="text-gray-900">{formatCents(line.netCents)}</p>
            <p className="text-sm text-gray-600">
              {line.unit === "flat" && line.quantity === 1
                ? t("pauschal")
                : `${formatQuantity(line.quantity)} ${t(UNITS[line.unit])} × ${formatCents(line.unitCents)}`}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
};

/**
 * An offer as the customer reads it. The office sees the same part before it
 * releases, so nothing is a surprise.
 */
export const OfferView = ({ offer }: { offer: CustomerOffer }) => {
  const t = useT();
  const counted = offer.lines.filter(({ optional }) => !optional);
  const optional = offer.lines.filter((line) => line.optional);
  const note = kindNote(offer);
  return (
    <article className="flex flex-col gap-5">
      <header>
        <h2 className="break-words text-xl font-bold text-gray-900">
          {offer.title}
        </h2>
        <p className="mt-1 text-sm text-gray-600">
          {[
            offer.number && t(`Angebot ${offer.number}`),
            offer.version > 1 && t(`Fassung ${offer.version}`),
            offer.date && t(`vom ${formatDay(offer.date)}`),
            t(`gültig bis ${formatDay(offer.validUntil)}`),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {offer.recipient && (
          <p className="mt-3 whitespace-pre-line break-words text-gray-900">
            {offer.recipient}
          </p>
        )}
      </header>
      {note && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm font-medium text-gray-900">
          {t(note)}
        </p>
      )}
      {offer.texts.intro.trim() && (
        <p className="whitespace-pre-line break-words text-gray-900">
          {offer.texts.intro}
        </p>
      )}
      {offer.parts?.map((part) => (
        <section key={part.key} aria-label={serviceName(part, t)}>
          <PartHeading part={part} />
          <Lines
            lines={counted.filter(({ service }) => service === part.key)}
          />
        </section>
      ))}
      {(offer.parts ? [] : (Object.keys(OFFER_GROUPS) as OfferGroup[])).map(
        (group) => {
          const lines = counted.filter((line) => line.group === group);
          const sum = offer.groups.find((entry) => entry.group === group);
          if (!lines.length || !sum) return null;
          return (
            <section key={group} aria-label={t(OFFER_GROUPS[group])}>
              <div className="flex items-baseline justify-between gap-4 border-b border-gray-300 pb-1 font-semibold text-gray-900">
                <h3>{t(OFFER_GROUPS[group])}</h3>
                <span>{formatCents(sum.netCents)}</span>
              </div>
              <Lines lines={lines} />
            </section>
          );
        }
      )}
      <TotalsList totals={offer.totals} tax={offer.tax} />
      {offer.tax.rate === 0 && (
        <p className="text-sm text-gray-600">{t(offer.tax.reason)}</p>
      )}
      {optional.length > 0 && (
        <section aria-label={t("Auf Wunsch")}>
          <h3 className="border-b border-gray-300 pb-1 font-semibold text-gray-900">
            {t("Auf Wunsch")}{" "}
            <span className="font-normal text-gray-600">
              {t("(nicht in der Summe)")}
            </span>
          </h3>
          <Lines lines={optional} />
        </section>
      )}
      <Text title={t(OFFER_TEXTS.service.label)} text={offer.texts.service} />
      <Text title={t(OFFER_TEXTS.excluded.label)} text={offer.texts.excluded} />
      <Text
        title={t(OFFER_TEXTS.assumptions.label)}
        text={offer.texts.assumptions}
      />
      <Text title={t(OFFER_TEXTS.payment.label)} text={offer.texts.payment} />
    </article>
  );
};

export default OfferView;
