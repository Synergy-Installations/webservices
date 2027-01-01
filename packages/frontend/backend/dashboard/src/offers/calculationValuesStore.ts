/** Reads and writes the Kalkulationswerte. Server only. */
import CalculationValuesModel, {
  CALCULATION_VALUES_ID,
} from "../db/models/calculationValues";
import { dbConnect } from "../db/utils/mongodb";
import { ownDocumentId } from "../platform/perCompany";
import { loadSetup } from "../builder/setupStore";
import {
  positionChanges,
  type PricesByService,
  type ServicePrices,
} from "../services/positions";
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

/** Stores the „typischen Positionen“ of one service, already checked. */
export async function saveServicePrices(
  serviceKey: string,
  prices: ServicePrices
): Promise<void> {
  await dbConnect();
  await CalculationValuesModel.updateOne(
    { _id: ownDocumentId(CALCULATION_VALUES_ID) },
    { $set: { [`services.${serviceKey}`]: prices, updatedAt: new Date() } },
    { upsert: true }
  );
}

/** All of them at once, for the „Verlauf“. */
export async function replaceServicePrices(
  prices: PricesByService | undefined
): Promise<void> {
  await dbConnect();
  await CalculationValuesModel.updateOne(
    { _id: ownDocumentId(CALCULATION_VALUES_ID) },
    prices
      ? { $set: { services: prices, updatedAt: new Date() } }
      : { $unset: { services: "" }, $set: { updatedAt: new Date() } },
    { upsert: !!prices }
  );
}

/** What is different, in words, with the names the services have now. */
export async function servicePriceChanges(
  before: PricesByService | undefined,
  after: PricesByService | undefined
): Promise<ReturnType<typeof positionChanges>> {
  const keys = Array.from(
    new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])
  );
  if (!keys.length) return [];
  const { services } = await loadSetup("services");
  return keys.flatMap((key) =>
    positionChanges(
      services.find((service) => service.key === key)?.name ?? key,
      before?.[key],
      after?.[key]
    )
  );
}
