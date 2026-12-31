/** What the planning of an appointment knows about an Anfrage. Server only. */
import { offerKwp } from "../offers/plantSize";
import { isFeatureOn } from "../platform/featureStore";
import { extractSubmitFields, type SubmitFields } from "./submitFields";

export interface JobFields extends SubmitFields {
  /** Where the size of the plant is from. */
  powerFrom: "answers" | "offer";
}

/**
 * Like `extractSubmitFields`, but the offer the customer accepted knows the
 * size better than the first questionnaire: that is what will be built.
 */
export async function loadJobFields(submit: {
  _id?: unknown;
}): Promise<JobFields> {
  const fields = extractSubmitFields(submit);
  let kWp = 0;
  if (await isFeatureOn("offers")) {
    // Only then: the planning works without the offers.
    const { acceptedOffer } = await import("../offers/offerStore");
    const offer = await acceptedOffer(String(submit._id));
    kWp = offer ? offerKwp(offer.content) : 0;
  }
  return kWp
    ? { ...fields, kWp, powerFrom: "offer" }
    : { ...fields, powerFrom: "answers" };
}
