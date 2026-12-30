import type { OfferLine } from "../lines";
import { emptyContent, Offer, OfferContent } from "../offer";

/** An invented offer whose secrets are easy to find in an answer. */
export const SECRETS = {
  purchaseCents: 77_77,
  markupPercent: 33.3,
  source: "GEHEIME-LISTE",
  note: "GEHEIME-NOTIZ",
  question: "OFFENE-FRAGE",
};

export const exampleLine = (change: Partial<OfferLine> = {}): OfferLine => ({
  id: "mounting",
  group: "labour",
  description: "Montage",
  type: "",
  quantity: 10,
  unit: "kwp",
  optional: false,
  unitCents: 103_67,
  articleId: "a".repeat(24),
  purchaseCents: SECRETS.purchaseCents,
  markupPercent: SECRETS.markupPercent,
  price: { source: SECRETS.source, assumed: true, asOf: "2027-01-15" },
  fromClaude: false,
  ...change,
});

export const exampleContent = (
  change: Partial<OfferContent> = {}
): OfferContent =>
  emptyContent({
    validUntil: "2027-03-31",
    title: "Photovoltaik-Anlage mit 10 kWp",
    recipient: "Maria Muster\nMusterstraße 1\n1000 Musterstadt",
    lines: [exampleLine()],
    internalNote: SECRETS.note,
    openQuestions: [SECRETS.question],
    ...change,
  });

export const exampleOffer = (
  state: Offer["release"]["state"] = "sent",
  change: Partial<Offer> = {}
): Offer => {
  const step = {
    by: { kind: "person" as const, userId: "SECRET-USER" },
    at: new Date("2027-03-01T10:00:00Z"),
  };
  return {
    _id: "1".repeat(24),
    submitId: "2".repeat(24),
    seriesId: "3".repeat(24),
    number: state === "draft" ? null : "2027-004",
    release: {
      state,
      version: 1,
      writtenBy: [step.by],
      released: state === "draft" ? null : step,
      sent: state === "sent" ? step : null,
      withdrawn: state === "withdrawn" ? step : null,
    },
    content: exampleContent(),
    priceCheck: { check: null, missing: ["GEHEIME-PRÜFUNG"] },
    onHoldSince: null,
    answer: null,
    pdf: null,
    sentTo: "maria@example.com",
    revision: 3,
    createdAt: step.at,
    updatedAt: step.at,
    ...change,
  };
};
