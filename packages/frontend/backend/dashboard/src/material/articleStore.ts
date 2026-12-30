/** Reads and writes articles and their prices. Server only. */
import { Types } from "mongoose";
import ArticleModel, { ArticleInterface } from "../db/models/article";
import PriceMapping from "../db/models/priceMapping";
import { dbConnect } from "../db/utils/mongodb";
import type { PricedArticle } from "../offers/calculation";
import { omitFields } from "../platform/inputs";
import { formatCents } from "../platform/money";
import { TENANT_ID } from "../platform/tenant";
import {
  ArticleInput,
  ArticlePrices,
  PurchasePrice,
  withPrice,
} from "./article";
import type { Change } from "./changes";
import {
  ColumnMapping,
  compareRows,
  ImportDefaults,
  ImportRow,
  PriceImportInput,
} from "./priceImport";
import { PRICE_SOURCES } from "./priceSource";

/** An article as the page „Partner & Preise“ gets it. */
export interface StoredArticle extends ArticleInput, ArticlePrices {
  _id: string;
}

const priceOf = (price: PurchasePrice): PurchasePrice => ({
  cents: price.cents,
  source: price.source,
  assumed: price.assumed,
  asOf: price.asOf,
});

export const toStoredArticle = (doc: ArticleInterface): StoredArticle => ({
  _id: String(doc._id),
  number: doc.number ?? "",
  name: doc.name,
  group: doc.group,
  goodsGroup: doc.goodsGroup,
  unit: doc.unit,
  partnerId: doc.partnerId ? String(doc.partnerId) : null,
  roofTypes: doc.roofTypes ?? [],
  active: doc.active !== false,
  price: doc.price ? priceOf(doc.price) : null,
  earlierPrices: (doc.earlierPrices ?? []).map(priceOf),
});

export async function listArticles(): Promise<StoredArticle[]> {
  await dbConnect();
  const docs = await ArticleModel.find({ tenantId: TENANT_ID })
    .sort({ name: 1 })
    .lean<ArticleInterface[]>();
  return docs.map(toStoredArticle);
}

/** What the calculation of an offer needs: active articles, newest price. */
export async function loadPricedArticles(
  ids?: readonly string[]
): Promise<PricedArticle[]> {
  await dbConnect();
  const docs = await ArticleModel.find(
    {
      tenantId: TENANT_ID,
      // An article of an old offer may be inactive by now.
      ...(ids ? { _id: { $in: ids } } : { active: true }),
    },
    "-earlierPrices"
  )
    .sort({ name: 1 })
    .lean<ArticleInterface[]>();
  return docs.map((doc) =>
    omitFields(toStoredArticle(doc), ["earlierPrices", "partnerId"])
  );
}

/** The same number twice at one dealer (unique index). */
export const isDuplicate = (error: unknown): boolean =>
  (error as { code?: unknown } | null)?.code === 11000;

/** How the list of a dealer was read last time. */
export async function loadPriceMapping(
  partnerId: string | null
): Promise<{ mapping: ColumnMapping; defaults: ImportDefaults } | null> {
  await dbConnect();
  const doc = await PriceMapping.findOne(
    { tenantId: TENANT_ID, partnerId },
    "mapping defaults"
  ).lean<{ mapping: ColumnMapping; defaults: ImportDefaults }>();
  return doc ? { mapping: doc.mapping, defaults: doc.defaults } : null;
}

async function compare(partnerId: string | null, input: PriceImportInput) {
  await dbConnect();
  const read = PRICE_SOURCES[input.kind].read(input.content);
  if ("error" in read) return read;
  const articles = await ArticleModel.find({
    tenantId: TENANT_ID,
    partnerId,
  }).lean<ArticleInterface[]>();
  const compared = compareRows(
    read.table,
    input,
    articles.map((doc) => ({
      _id: String(doc._id),
      number: doc.number ?? "",
      name: doc.name,
      unit: doc.unit,
      cents: doc.price?.cents ?? null,
    }))
  );
  return "error" in compared ? compared : { rows: compared.rows, articles };
}

export async function previewPriceImport(
  partnerId: string | null,
  input: PriceImportInput
): Promise<{ rows: ImportRow[] } | { error: string }> {
  const result = await compare(partnerId, input);
  return "error" in result ? result : { rows: result.rows };
}

export interface AppliedImport {
  created: number;
  changed: number;
  /** Same price, but its Stand is new. */
  confirmed: number;
  /** Unclear, or changed by somebody else at the same moment. */
  skipped: number;
  /** For the Änderungsprotokoll. */
  changes: Change[];
}

/** Names of single prices in one entry of the Änderungsprotokoll. */
const MAX_LOGGED = 200;

export async function applyPriceImport(
  partnerId: string | null,
  input: PriceImportInput
): Promise<AppliedImport | { error: string }> {
  const result = await compare(partnerId, input);
  if ("error" in result) return result;
  const known = new Map(result.articles.map((doc) => [String(doc._id), doc]));
  const applied: AppliedImport = {
    created: 0,
    changed: 0,
    confirmed: 0,
    skipped: 0,
    changes: [],
  };
  const operations: { write: any; row: ImportRow }[] = [];
  for (const row of result.rows) {
    if (row.state === "unclear" || row.cents === null) {
      applied.skipped += 1;
      continue;
    }
    const price: PurchasePrice = { cents: row.cents, ...input.provenance };
    const doc = row.articleId ? known.get(row.articleId) : undefined;
    if (!doc) {
      operations.push({
        row,
        write: {
          insertOne: {
            document: {
              tenantId: TENANT_ID,
              partnerId: partnerId && new Types.ObjectId(partnerId),
              number: row.number,
              name: row.name,
              ...input.defaults,
              unit: row.unit,
              roofTypes: [],
              price,
              earlierPrices: [],
              active: true,
            },
          },
        },
      });
      continue;
    }
    const prices = withPrice(
      { price: doc.price ?? null, earlierPrices: doc.earlierPrices ?? [] },
      price
    );
    if (!prices) {
      applied.confirmed += 1;
      continue;
    }
    operations.push({
      row,
      write: {
        updateOne: {
          // Nobody else changed the article since we looked.
          filter: { _id: doc._id, updatedAt: doc.updatedAt },
          update: { $set: prices },
        },
      },
    });
  }

  if (operations.length) {
    let failed = new Set<number>();
    let result;
    try {
      result = await ArticleModel.bulkWrite(
        operations.map(({ write }) => write),
        { ordered: false }
      );
    } catch (error) {
      const { writeErrors, result: partly } = error as {
        writeErrors?: { index: number }[];
        result?: { matchedCount?: number };
      };
      if (!Array.isArray(writeErrors)) throw error;
      failed = new Set(writeErrors.map(({ index }) => index));
      result = partly;
    }
    operations.forEach(({ row }, index) => {
      if (failed.has(index)) {
        applied.skipped += 1;
        return;
      }
      if (row.state === "new") applied.created += 1;
      else if (row.state === "changed") applied.changed += 1;
      else applied.confirmed += 1;
      if (row.state !== "same" && applied.changes.length < MAX_LOGGED) {
        applied.changes.push({
          key: row.name || row.number,
          before:
            row.beforeCents === null ? null : formatCents(row.beforeCents),
          after: formatCents(row.cents!),
        });
      }
    });
    // Updates that found the price changed meanwhile.
    const updates = operations.filter(
      ({ row }, index) => row.articleId && !failed.has(index)
    ).length;
    const missed = Math.max(0, updates - (result?.matchedCount ?? updates));
    applied.skipped += missed;
    applied.changed = Math.max(0, applied.changed - missed);
  }

  await PriceMapping.updateOne(
    { tenantId: TENANT_ID, partnerId },
    { $set: { mapping: input.mapping, defaults: input.defaults } },
    { upsert: true }
  );
  return applied;
}
