import { Schema } from "mongoose";
import type { CalculationValues } from "../../offers/calculationValues";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";

/**
 * Prices for the work, surcharges and Aufschläge the calculation of an offer
 * works with: one document with a fixed `_id`, like the other settings. The
 * parts are checked before they are stored and again when they are read
 * (offers/calculationValues.ts). For the office only.
 */
export interface CalculationValuesInterface extends CalculationValues {
  _id: string;
  tenantId: string;
  updatedAt: Date;
}

const part = { type: Schema.Types.Mixed, required: false };

const CalculationValuesSchema = new Schema<CalculationValuesInterface>(
  {
    _id: { type: String, required: true },
    tenantId: tenantField,
    labour: part,
    surcharges: part,
    running: part,
    margins: part,
    check: part,
    partner: part,
    provenance: part,
    updatedAt: { type: Date, required: true },
  },
  // An emptied part stays as {}.
  { minimize: false }
);

export const CALCULATION_VALUES_ID = "calculationValues";

export default defineModel<CalculationValuesInterface>(
  "CalculationValues",
  CalculationValuesSchema,
  "settings"
);
