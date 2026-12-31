import { Schema } from "mongoose";
import { defineModel } from "../utils/defineModel";

/**
 * The price list of the PV-Konfigurator. Like the Regelwerk (./settings.ts) it
 * is one document with a fixed `_id`, uploaded in the dashboard. The prices
 * are never part of the code.
 */
export interface PvPriceListInterface {
  _id: string;
  /** The checked list as JSON, so that names of systems can be anything. */
  json: string;
  uploadedAt: Date;
}

const PvPriceListSchema = new Schema<PvPriceListInterface>({
  _id: { type: String, required: true },
  json: { type: String, required: true },
  uploadedAt: { type: Date, required: true },
});

export const PV_PRICE_LIST_ID = "pvPriceList";

export default defineModel<PvPriceListInterface>(
  "PvPriceList",
  "company",
  PvPriceListSchema,
  "settings"
);
