/** Reads and writes the Kalkulationswerte. Server only. */
import CalculationValuesModel, {
  CALCULATION_VALUES_ID,
} from "../db/models/calculationValues";
import { dbConnect } from "../db/utils/mongodb";
import { ownDocumentId } from "../platform/perCompany";
import {
  CalculationValues,
  readValues,
  SavedSection,
} from "./calculationValues";

/** Empty as long as nobody filled them in. */
export async function loadCalculationValues(): Promise<CalculationValues> {
  await dbConnect();
  return readValues(
    await CalculationValuesModel.findById(
      ownDocumentId(CALCULATION_VALUES_ID)
    ).lean()
  );
}

/**
 * Stores one (checked) part and returns what was there before. Two people
 * can save two parts at the same time.
 */
export async function saveValueSection({
  section,
  value,
  provenance,
}: SavedSection): Promise<CalculationValues> {
  await dbConnect();
  const place = `provenance.${section}`;
  return readValues(
    await CalculationValuesModel.findOneAndUpdate(
      { _id: ownDocumentId(CALCULATION_VALUES_ID) },
      {
        $set: {
          [section]: value,
          updatedAt: new Date(),
          ...(provenance ? { [place]: provenance } : {}),
        },
        ...(provenance ? {} : { $unset: { [place]: "" } }),
      },
      { upsert: true, new: false }
    ).lean()
  );
}
