import OfferModel from "../db/models/offer";
import { deleteBy, type DeletionStep } from "../platform/deletionStep";

/** Offers of an Anfrage that go when it is deleted. */
export const OFFER_DELETION: readonly DeletionStep[] = [deleteBy(OfferModel)];
