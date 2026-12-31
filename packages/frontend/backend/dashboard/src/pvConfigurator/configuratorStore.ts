/** Reads and writes the own PV-Konfiguratoren of a company. Server only. */
import PvConfiguratorModel, {
  type PvConfiguratorInterface,
} from "../db/models/pvConfigurator";
import { isDocumentId } from "../platform/inputs";
import { PerCompany } from "../platform/perCompany";
import {
  type PvOptions,
  readPvOptions,
  type ShownPvOptions,
  shownPvOptions,
} from "./options";
import {
  describePriceList,
  parsePriceList,
  type PvPriceList,
  type PvPriceListInfo,
} from "./prices";

/** More nobody can keep apart. */
export const MAX_CONFIGURATORS = 30;

/** What the dashboard knows; the prices of the list stay on the server. */
export interface PvConfiguratorView {
  id: string;
  name: string;
  version: number;
  updatedAt: string;
  options: PvOptions;
  prices: (PvPriceListInfo & { uploadedAt: string }) | null;
}

/** For visitors and their prices. */
export interface OwnConfigurator {
  options: PvOptions;
  shown: ShownPvOptions;
  list: PvPriceList | null;
}

const listOf = (doc: PvConfiguratorInterface): PvPriceList | null => {
  if (!doc.priceList) return null;
  const result = parsePriceList(JSON.parse(doc.priceList));
  if ("error" in result) {
    throw new Error(`Stored PV price list is broken: ${result.error}`);
  }
  return result.list;
};

export const toConfiguratorView = (
  doc: PvConfiguratorInterface
): PvConfiguratorView => {
  const list = listOf(doc);
  return {
    id: String(doc._id),
    name: doc.name,
    version: doc.version,
    updatedAt: new Date(doc.updatedAt).toISOString(),
    options: readPvOptions(doc.options),
    prices: list && {
      ...describePriceList(list),
      uploadedAt: new Date(doc.pricesAt ?? doc.updatedAt).toISOString(),
    },
  };
};

/** Sliders ask for a price again and again; see priceListStore.ts. */
const CACHE_TTL_MS = 30_000;
const cache = new PerCompany<
  Map<string, { value: OwnConfigurator | null; at: number }>
>();

/** Null: there is none (any more). */
export async function loadConfigurator(
  id: string
): Promise<OwnConfigurator | null> {
  const known = cache.get() ?? new Map();
  cache.set(known);
  const cached = known.get(id);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.value;
  const doc = await findConfigurator(id);
  const options = doc && readPvOptions(doc.options);
  const value = doc &&
    options && {
      options,
      shown: shownPvOptions(id, doc.name, options),
      list: listOf(doc),
    };
  known.set(id, { value, at: Date.now() });
  return value;
}

export const listConfigurators = (): Promise<PvConfiguratorInterface[]> =>
  PvConfiguratorModel.find()
    .sort({ name: 1 })
    .lean<PvConfiguratorInterface[]>();

/** To choose from in the questionnaires: names by id. */
export async function configuratorNames(): Promise<Record<string, string>> {
  const docs = await PvConfiguratorModel.find({}, "name")
    .sort({ name: 1 })
    .lean<Pick<PvConfiguratorInterface, "_id" | "name">[]>();
  return Object.fromEntries(docs.map(({ _id, name }) => [String(_id), name]));
}

export const findConfigurator = async (
  id: string
): Promise<PvConfiguratorInterface | null> =>
  isDocumentId(id)
    ? PvConfiguratorModel.findOne({ _id: id }).lean<PvConfiguratorInterface>()
    : null;

/** A copy takes the price list along. */
export async function createConfigurator(
  name: string,
  options: PvOptions,
  original: PvConfiguratorInterface | null = null
): Promise<PvConfiguratorInterface | "full"> {
  if ((await PvConfiguratorModel.countDocuments()) >= MAX_CONFIGURATORS) {
    return "full";
  }
  const now = new Date();
  const doc = await PvConfiguratorModel.create({
    name,
    options,
    priceList: original?.priceList ?? null,
    pricesAt: original?.pricesAt ?? null,
    createdAt: now,
    updatedAt: now,
  });
  return doc.toObject() as PvConfiguratorInterface;
}

/** Null: somebody else saved or deleted it meanwhile. */
export async function saveConfigurator(
  id: string,
  version: number,
  changes: { name: string; options: PvOptions }
): Promise<PvConfiguratorInterface | null> {
  const doc = await PvConfiguratorModel.findOneAndUpdate(
    { _id: id, version },
    { $set: { ...changes, updatedAt: new Date() }, $inc: { version: 1 } },
    { new: true }
  ).lean<PvConfiguratorInterface>();
  cache.clear();
  return doc;
}

/** `null` takes the prices away. Does not touch what somebody is typing. */
export async function saveConfiguratorPrices(
  id: string,
  list: PvPriceList | null
): Promise<PvConfiguratorInterface | null> {
  const now = new Date();
  const doc = await PvConfiguratorModel.findOneAndUpdate(
    { _id: id },
    {
      $set: {
        priceList: list && JSON.stringify(list),
        pricesAt: list && now,
        updatedAt: now,
      },
    },
    { new: true }
  ).lean<PvConfiguratorInterface>();
  cache.clear();
  return doc;
}

export async function deleteConfigurator(id: string): Promise<void> {
  await PvConfiguratorModel.deleteOne({ _id: id });
  cache.clear();
}
