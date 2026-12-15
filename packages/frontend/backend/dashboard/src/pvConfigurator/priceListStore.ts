/** Reads and writes the price list of the PV-Konfigurator. Server only. */
import PvPriceListModel, { PV_PRICE_LIST_ID } from "../db/models/pvPriceList";
import {
  describePriceList,
  parsePriceList,
  type PvPriceList,
  type PvPriceListInfo,
} from "./prices";

/** What the dashboard shows; the prices stay on the server. */
export interface StoredPriceListInfo extends PvPriceListInfo {
  uploadedAt: string;
}

interface Stored {
  list: PvPriceList;
  uploadedAt: Date;
}

/** Sliders ask for a price again and again; the list rarely changes. */
const CACHE_TTL_MS = 30_000;
let cached: { value: Stored | null; at: number } | null = null;

async function read(): Promise<Stored | null> {
  const doc = await PvPriceListModel.findById(PV_PRICE_LIST_ID).lean<{
    json: string;
    uploadedAt: Date;
  }>();
  if (!doc) return null;
  const result = parsePriceList(JSON.parse(doc.json));
  if ("error" in result) {
    throw new Error(`Stored PV price list is broken: ${result.error}`);
  }
  return { list: result.list, uploadedAt: doc.uploadedAt };
}

/** The stored list, or null as long as none was uploaded. */
export async function loadPriceList(): Promise<PvPriceList | null> {
  if (!cached || Date.now() - cached.at >= CACHE_TTL_MS) {
    cached = { value: await read(), at: Date.now() };
  }
  return cached.value?.list ?? null;
}

export async function loadPriceListInfo(): Promise<StoredPriceListInfo | null> {
  const stored = await read();
  return (
    stored && {
      ...describePriceList(stored.list),
      uploadedAt: new Date(stored.uploadedAt).toISOString(),
    }
  );
}

export async function savePriceList(list: PvPriceList): Promise<void> {
  await PvPriceListModel.updateOne(
    { _id: PV_PRICE_LIST_ID },
    { $set: { json: JSON.stringify(list), uploadedAt: new Date() } },
    { upsert: true }
  );
  cached = null;
}

/** Without a list the website offers a personal offer instead of a price. */
export async function removePriceList(): Promise<void> {
  await PvPriceListModel.deleteOne({ _id: PV_PRICE_LIST_ID });
  cached = null;
}
