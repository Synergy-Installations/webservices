/**
 * Colours and words of offers, for all lists. A .tsx file although it has no
 * JSX: it stands next to components that use it.
 */
import type { Release } from "@com.synergy/frontend-backend-dashboard/platform/release";
import type { OfferStatus } from "@com.synergy/frontend-backend-dashboard/offers/offer";
import type { RequestStatus } from "@com.synergy/frontend-backend-dashboard/material/materialRequest";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import type { StatusTone } from "../shared/page/StatusBadge";

export const OFFER_TONES: Record<OfferStatus, StatusTone> = {
  draft: "neutral",
  released: "warning",
  sent: "info",
  onHold: "neutral",
  expired: "warning",
  accepted: "success",
  declined: "neutral",
  withdrawn: "neutral",
};

export const REQUEST_TONES: Record<RequestStatus, StatusTone> = {
  draft: "neutral",
  released: "warning",
  sent: "info",
  answered: "success",
  withdrawn: "neutral",
};

export const dayOf = (moment: Date | string): string =>
  formatDay(todayInVienna(new Date(moment)));

/** „gesendet am 03.01.2027“: the last thing that happened. */
export function releaseWords({ state, released, sent, withdrawn }: Release) {
  if (state === "withdrawn" && withdrawn) {
    return `zurückgezogen am ${dayOf(withdrawn.at)}`;
  }
  if (state === "sent" && sent) return `gesendet am ${dayOf(sent.at)}`;
  if (released) return `freigegeben am ${dayOf(released.at)}`;
  return null;
}
