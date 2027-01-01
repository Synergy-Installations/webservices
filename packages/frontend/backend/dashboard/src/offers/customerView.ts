/**
 * What a customer gets of an offer. A list of what is allowed, not of what is
 * left out: a new field of an offer stays in the office until somebody adds
 * it here. Pure.
 */
import type { OfferGroup, Unit } from "../material/groups";
import type { Tax, Totals } from "../platform/money";
import { todayInVienna } from "../platform/inputs";
import {
  canAnswerOnline,
  isReleased,
  Offer,
  OfferKind,
  offerStatus,
  OfferStatus,
  OfferTexts,
} from "./offer";
import {
  GroupTotal,
  groupTotals,
  lineNet,
  type OfferLine,
  offerTotals,
  type ServicePart,
  serviceParts,
} from "./lines";

export interface CustomerLine {
  id: string;
  group: OfferGroup;
  description: string;
  type: string;
  quantity: number;
  unit: Unit;
  optional: boolean;
  unitCents: number;
  netCents: number;
  /** Key of the part it stands in, if the offer has several. */
  service?: string;
}

export interface CustomerOffer {
  _id: string;
  number: string | null;
  version: number;
  status: OfferStatus;
  title: string;
  kind: OfferKind;
  tolerancePercent: number | null;
  recipient: string;
  texts: OfferTexts;
  validUntil: string;
  tax: Tax;
  lines: CustomerLine[];
  groups: GroupTotal[];
  totals: Totals;
  /** One for each service; missing unless there are several. */
  parts?: ServicePart[];
  /** Day of the release. */
  date: string | null;
  answer: { accepted: boolean; name: string; at: Date | string } | null;
  /** „Annehmen“ and „Ablehnen“ are shown. */
  canAnswer: boolean;
}

/** An offer that no longer counts: only that it does not. */
export interface GoneOffer {
  _id: string;
  number: string | null;
  version: number;
  status: "withdrawn";
}

/** Also the preview for the office, so both are always the same. */
export function offerForCustomer(
  offer: Offer,
  {
    acceptOnline,
    today = todayInVienna(),
  }: { acceptOnline: boolean; today?: string }
): CustomerOffer {
  const { content, answer, release } = offer;
  const status = offerStatus(offer, today);
  const day = release.released?.at;
  const { services = [] } = content;
  const parts = serviceParts(content.lines, services);
  const serviceOf = ({ service: key }: OfferLine) =>
    services.find((service) => service.key === key);
  // „Auf Wunsch“ stands below all parts: there it says what it is for.
  const typeOf = (line: OfferLine) =>
    line.optional && services.length > 1
      ? [line.type, serviceOf(line)?.name].filter(Boolean).join(", ")
      : line.type;
  return {
    _id: offer._id,
    number: offer.number,
    version: release.version,
    // „Auf Eis“ is a word of the office.
    status: status === "onHold" ? release.state : status,
    title: content.title,
    kind: content.kind,
    tolerancePercent: content.tolerancePercent,
    recipient: content.recipient,
    texts: {
      intro: content.texts.intro,
      service: content.texts.service,
      excluded: content.texts.excluded,
      assumptions: content.texts.assumptions,
      payment: content.texts.payment,
    },
    validUntil: content.validUntil,
    tax: content.tax,
    lines: content.lines.map((line) => ({
      id: line.id,
      group: line.group,
      description: line.description,
      type: typeOf(line),
      quantity: line.quantity,
      unit: line.unit,
      optional: line.optional,
      unitCents: line.unitCents ?? 0,
      netCents: lineNet(line) ?? 0,
      ...(parts.length ? { service: serviceOf(line)?.key ?? "" } : {}),
    })),
    groups: groupTotals(content.lines),
    totals: offerTotals(content.lines, content.tax),
    ...(parts.length
      ? {
          parts: parts.map(({ key, name, netCents }) => ({
            key,
            name,
            netCents,
          })),
        }
      : {}),
    date: day ? todayInVienna(new Date(day)) : null,
    answer: answer && {
      accepted: answer.accepted,
      name: answer.name,
      at: answer.at,
    },
    canAnswer: acceptOnline && canAnswerOnline(offer, today),
  };
}

/** Everything a customer may know about the offers of the own Anfrage. */
export function offersForCustomer(
  offers: readonly Offer[],
  options: { acceptOnline: boolean; today?: string }
): { offers: CustomerOffer[]; gone: GoneOffer[] } {
  return {
    offers: offers
      .filter((offer) => isReleased(offer) || offer.answer?.accepted)
      .map((offer) => offerForCustomer(offer, options)),
    gone: offers
      // Never sent: the customer has not seen it either.
      .filter(
        ({ release, answer }) =>
          release.state === "withdrawn" && release.sent && !answer?.accepted
      )
      .map(({ _id, number, release }) => ({
        _id,
        number,
        version: release.version,
        status: "withdrawn" as const,
      })),
  };
}
