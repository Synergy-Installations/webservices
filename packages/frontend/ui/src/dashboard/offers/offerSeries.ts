import type { Offer } from "@com.synergy/frontend-backend-dashboard/offers/offer";

export interface OfferSeries {
  newest: Offer;
  /** The newest of them first. */
  older: Offer[];
}

/** The versions of each offer together; the offer worked on last comes first. */
export function offerSeries(offers: readonly Offer[]): OfferSeries[] {
  const bySeries = new Map<string, Offer[]>();
  for (const offer of offers) {
    bySeries.set(offer.seriesId, [
      ...(bySeries.get(offer.seriesId) ?? []),
      offer,
    ]);
  }
  return Array.from(bySeries.values())
    .map((versions) => {
      const [newest, ...older] = [...versions].sort(
        (a, b) => b.release.version - a.release.version
      );
      return { newest, older };
    })
    .sort(
      (a, b) =>
        // An accepted offer is the one that counts.
        Number(!!b.newest.answer?.accepted) -
          Number(!!a.newest.answer?.accepted) ||
        +new Date(b.newest.createdAt) - +new Date(a.newest.createdAt)
    );
}
