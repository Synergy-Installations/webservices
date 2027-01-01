/**
 * What a new offer holds: from the calculation or empty. For the route of
 * the offers and for „Abläufe“, which may begin a draft but never release
 * it. Server only.
 */
import { ownStart } from "../builder/ownText";
import Submit from "../db/models/submit";
import { loadPricedArticles } from "../material/articleStore";
import { featureConfig } from "../platform/featureStore";
import { formatDay, todayInVienna } from "../platform/inputs";
import type { ProjectOfServices } from "../services/serviceStore";
import {
  calculate,
  type Calculation,
  type CalculationInput,
} from "./calculation";
import { loadCalculationValues } from "./calculationValuesStore";
import { contentFromCalculation, offerTitle } from "./createContent";
import { dayAfter, emptyContent, type OfferContent } from "./offer";
import { lastPaymentText } from "./offerStore";
import { PREFILL_FIELDS, recipientOf } from "./prefill";
import { articleIdsOf, servicesOfInput } from "./serviceCalculation";
import { startCalculation } from "./startCalculation";

export interface SubmitForOffer extends ProjectOfServices {
  title?: string | null;
  emailAddress?: string | null;
}

export const submitForOffer = (id: string): Promise<SubmitForOffer | null> =>
  Submit.findById(id, PREFILL_FIELDS).lean<SubmitForOffer>();

/** Calculates with the values and prices of now. */
export async function calculateNow(
  input: CalculationInput
): Promise<Calculation> {
  const [values, articles, { priceMaxAgeDays }] = await Promise.all([
    loadCalculationValues(),
    loadPricedArticles(articleIdsOf(input)),
    featureConfig("dealers"),
  ]);
  return calculate(input, {
    values,
    articles,
    today: todayInVienna(),
    maxAgeDays: priceMaxAgeDays,
  });
}

/** What a new offer begins with, if the company wrote it itself. */
export const ownOfferIntro = async ({
  recipient,
  title,
  validUntil,
}: {
  recipient: string;
  title: string;
  validUntil: string;
}): Promise<string | undefined> =>
  (
    await ownStart("offerIntro", {
      "kunde.name": recipient.split("\n")[0],
      "angebot.titel": title,
      "angebot.gueltig": formatDay(validUntil),
    })
  )?.body;

/** `input`: the calculation it comes from; null begins with nothing. */
export async function newOfferContent(
  submit: SubmitForOffer,
  input: CalculationInput | null
): Promise<OfferContent> {
  const [{ validDays }, payment] = await Promise.all([
    featureConfig("offers"),
    lastPaymentText(),
  ]);
  const start = {
    validUntil: dayAfter(todayInVienna(), validDays),
    recipient: recipientOf(submit),
  };
  const introFor = (title: string) => ownOfferIntro({ ...start, title });
  if (input) {
    return contentFromCalculation(input, await calculateNow(input), {
      ...start,
      payment,
      intro: await introFor(offerTitle(input)),
    });
  }
  const services = servicesOfInput(await startCalculation(submit));
  return emptyContent({
    ...start,
    texts: { payment, intro: (await introFor("")) ?? "" },
    ...(services.length ? { services } : {}),
  });
}
