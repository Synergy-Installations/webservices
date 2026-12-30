/** One line in the list „Angebote“. Pure. For the office only. */
import type { Totals } from "../platform/money";
import { offerTotals } from "./lines";
import {
  Attention,
  Offer,
  offerAttention,
  OfferKind,
  offerStatus,
  OfferStatus,
} from "./offer";

export interface OfferSummary {
  _id: string;
  submitId: string;
  /** „Titel – Name“ */
  project: string;
  number: string | null;
  version: number;
  title: string;
  kind: OfferKind;
  status: OfferStatus;
  validUntil: string;
  totals: Totals;
  attention: Attention[];
  updatedAt: Date | string;
}

/**
 * Only the version that counts: an old one is of no interest in the list
 * once there is a newer one.
 */
export function newestVersions(offers: readonly Offer[]): Offer[] {
  const newest = new Map<string, Offer>();
  for (const offer of offers) {
    const other = newest.get(offer.seriesId);
    if (!other || other.release.version < offer.release.version) {
      newest.set(offer.seriesId, offer);
    }
  }
  return offers.filter((offer) => newest.get(offer.seriesId) === offer);
}

export const summarize = (
  offer: Offer,
  project: string,
  options: { today?: string; maxAgeDays: number }
): OfferSummary => ({
  _id: offer._id,
  submitId: offer.submitId,
  project,
  number: offer.number,
  version: offer.release.version,
  title: offer.content.title,
  kind: offer.content.kind,
  status: offerStatus(offer, options.today),
  validUntil: offer.content.validUntil,
  totals: offerTotals(offer.content.lines, offer.content.tax),
  attention: offerAttention(offer, options),
  updatedAt: offer.updatedAt,
});
