/**
 * The calculation as somebody types it: numbers are text until
 * `readCalculationInput` reads them. Pure.
 */
import type { OfferGroup } from "@com.synergy/frontend-backend-dashboard/material/groups";
import type {
  CalculationInput,
  ChosenArticle,
} from "@com.synergy/frontend-backend-dashboard/offers/calculation";
import {
  OfferLine,
  unitPriceOf,
} from "@com.synergy/frontend-backend-dashboard/offers/lines";
import type { OfferContent } from "@com.synergy/frontend-backend-dashboard/offers/offer";
import { HAND_LINE } from "@com.synergy/frontend-backend-dashboard/offers/createContent";
import { readNumber } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  centsToInput,
  parseEuro,
} from "@com.synergy/frontend-backend-dashboard/platform/money";

/** Numbers of the form, by their name in `CalculationInput`. */
const NUMBERS = [
  "kwp",
  "modules",
  "kmPerDay",
  "days",
  "nights",
  "nightPersons",
  "hours",
  "persons",
] as const;
type NumberField = (typeof NUMBERS)[number];

export interface CalculationDraft extends Omit<
  CalculationInput,
  | NumberField
  | "articles"
  | "surcharges"
  | "effort"
  | "margins"
  | "lineMargins"
  | "externalCents"
  | "kilometres"
> {
  numbers: Record<NumberField, string>;
  articles: { articleId: string; quantity: string }[];
  surcharges: { key: string; metres: string }[];
  effort: { key: string; cents: string }[];
  margins: Partial<Record<OfferGroup, string>>;
  lineMargins: Record<string, string>;
  externalCents: string;
}

export const numberText = (value: number | null | undefined): string =>
  value === null || value === undefined ? "" : String(value).replace(".", ",");

const textsOf = <K extends string>(values: Partial<Record<K, number>>) =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      numberText(value as number),
    ])
  ) as Partial<Record<K, string>>;

export const draftOf = (input: CalculationInput): CalculationDraft => {
  const { kilometres: _calculated, ...rest } = input;
  return {
    ...rest,
    numbers: Object.fromEntries(
      NUMBERS.map((field) => [field, numberText(input[field])])
    ) as Record<NumberField, string>,
    articles: input.articles.map(({ articleId, quantity }: ChosenArticle) => ({
      articleId,
      quantity: numberText(quantity),
    })),
    surcharges: input.surcharges.map(({ key, metres }) => ({
      key,
      metres: numberText(metres),
    })),
    effort: input.effort.map(({ key, cents }) => ({
      key,
      cents: cents === null ? "" : centsToInput(cents),
    })),
    margins: textsOf(input.margins),
    lineMargins: textsOf(input.lineMargins) as Record<string, string>,
    externalCents: input.externalCents ? centsToInput(input.externalCents) : "",
  };
};

/** What `readCalculationInput` gets, here and on the server. */
export const bodyOf = ({ numbers, ...draft }: CalculationDraft) => ({
  ...draft,
  ...numbers,
});

/** An offer line while it is edited. */
export interface LineDraft extends Omit<
  OfferLine,
  "quantity" | "unitCents" | "purchaseCents" | "markupPercent"
> {
  quantity: string;
  unitCents: string;
  purchaseCents: string;
  markupPercent: string;
}

const amountText = (cents: number | null) =>
  cents === null ? "" : centsToInput(cents);

export const lineDraftOf = (line: OfferLine): LineDraft => ({
  ...line,
  quantity: numberText(line.quantity),
  unitCents: amountText(line.unitCents),
  purchaseCents: amountText(line.purchaseCents),
  markupPercent: numberText(line.markupPercent),
});

export const newHandLine = (
  id: string,
  start: Partial<LineDraft> = {}
): LineDraft => ({
  id: `${HAND_LINE}${id}`,
  group: "material",
  description: "",
  type: "",
  quantity: "1",
  unit: "piece",
  optional: false,
  unitCents: "",
  articleId: null,
  purchaseCents: "",
  markupPercent: "",
  price: null,
  fromClaude: false,
  ...start,
});

/**
 * A change by hand. Somebody looked at the line, so it is no longer only a
 * suggestion; and a price that was typed has no source of before.
 */
export function editLine(
  line: LineDraft,
  change: Partial<LineDraft>
): LineDraft {
  const next = { ...line, ...change };
  if ("unitCents" in change) {
    // Typed directly: it no longer follows from the Aufschlag.
    next.markupPercent = "";
    next.price = null;
  }
  if ("purchaseCents" in change) next.price = null;
  if (
    Object.keys(change).some(
      (key) => key !== "optional" && key !== "fromClaude"
    )
  ) {
    next.fromClaude = false;
  }
  return next;
}

/** One place up or down, within its group. */
export function moveLine<T extends { id: string; group: OfferGroup }>(
  lines: readonly T[],
  id: string,
  step: -1 | 1
): T[] {
  const index = lines.findIndex((line) => line.id === id);
  const { group } = lines[index] ?? {};
  let other = index + step;
  while (lines[other] && lines[other].group !== group) other += step;
  if (index < 0 || !lines[other]) return [...lines];
  const next = [...lines];
  [next[index], next[other]] = [next[other], next[index]];
  return next;
}

/** What is typed so far as a line, to add up; a typo counts as „no price“. */
export function readLine(line: LineDraft): OfferLine {
  const quantity = readNumber(line.quantity);
  const purchaseCents = parseEuro(line.purchaseCents);
  const markupPercent = readNumber(line.markupPercent);
  return {
    ...line,
    quantity: quantity !== null && quantity > 0 ? quantity : 0,
    purchaseCents,
    markupPercent,
    unitCents: unitPriceOf({
      purchaseCents,
      markupPercent,
      unitCents: parseEuro(line.unitCents),
    }),
  };
}

/** The whole offer while it is edited. */
export interface ContentDraft extends Omit<
  OfferContent,
  "lines" | "tolerancePercent" | "openQuestions"
> {
  lines: LineDraft[];
  tolerancePercent: string;
  /** One per line. */
  openQuestions: string;
}

export const contentDraftOf = (content: OfferContent): ContentDraft => ({
  ...content,
  lines: content.lines.map(lineDraftOf),
  tolerancePercent: numberText(content.tolerancePercent),
  openQuestions: content.openQuestions.join("\n"),
});

/** What `parseOfferContent` gets, here and on the server. */
export const contentBodyOf = (draft: ContentDraft) => ({
  ...draft,
  openQuestions: draft.openQuestions.split(/\r?\n/),
});

/** Open questions as a message to the customer, to copy. */
export const questionsAsMessage = (questions: readonly string[]): string =>
  [
    "Guten Tag,",
    questions.length === 1
      ? "für Ihr Angebot brauchen wir noch eine Angabe von Ihnen:"
      : "für Ihr Angebot brauchen wir noch ein paar Angaben von Ihnen:",
    questions
      .map((question, index) =>
        questions.length === 1 ? question : `${index + 1}. ${question}`
      )
      .join("\n"),
    "Vielen Dank!",
  ].join("\n\n");
