/**
 * Keeps the companies apart: every access of a model that belongs to a
 * company gets the company of the frame (platform/companyContext.ts), without
 * the caller doing anything. defineModel.ts puts it on.
 *
 * - Reading, changing and deleting: only documents of this company. Old
 *   documents without `tenantId` belong to the operator.
 * - Creating, also by upsert: the field is set.
 * - Naming another company in a filter or document, or changing `tenantId`,
 *   is an error — as is any access without a frame.
 */
import type { Aggregate, Query, Schema } from "mongoose";
import {
  companyFrame,
  type CompanyFrame,
  ForeignCompanyError,
  NoCompanyError,
} from "../../platform/companyContext";
import { isOperatorId, OPERATOR_ID } from "../../platform/tenant";

type Doc = Record<string, unknown>;

/** Collections of models: do they belong to a company or to everyone? */
const ownership = new Map<string, "company" | "everyone">();
export const noteOwnership = (
  collection: string,
  belongsTo: "company" | "everyone"
): void => {
  // Several models may share a collection (the settings), but not its owner.
  if ((ownership.get(collection) ?? belongsTo) !== belongsTo) {
    throw new Error(`Whose documents are in "${collection}"?`);
  }
  ownership.set(collection, belongsTo);
};

/** Of the models loaded so far, sorted. */
export const collectionsOfCompanies = (): string[] =>
  Array.from(ownership)
    .filter(([, belongsTo]) => belongsTo === "company")
    .map(([collection]) => collection)
    .sort();

const READS = ["find", "findOne", "countDocuments", "distinct"] as const;
const DELETES = ["deleteOne", "deleteMany", "findOneAndDelete"] as const;
const UPDATES = ["updateOne", "updateMany", "findOneAndUpdate"] as const;
const REPLACES = ["replaceOne", "findOneAndReplace"] as const;

/** Which `tenantId` a document of this company has. */
export const companyFilter = (companyId: string): unknown =>
  isOperatorId(companyId) ? { $in: [OPERATOR_ID, null] } : companyId;

const isPlain = (value: unknown): value is Doc =>
  !!value &&
  typeof value === "object" &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));

const isOwnFilter = (value: unknown, companyId: string): boolean =>
  value === companyId ||
  JSON.stringify(value) === JSON.stringify(companyFilter(companyId));

/** Is another company named anywhere in this filter? */
function refuseForeignFilter(filter: unknown, companyId: string): void {
  if (Array.isArray(filter)) {
    filter.forEach((entry) => refuseForeignFilter(entry, companyId));
    return;
  }
  if (!isPlain(filter)) return;
  for (const [key, value] of Object.entries(filter)) {
    if (key === "tenantId") {
      if (!isOwnFilter(value, companyId)) {
        throw new ForeignCompanyError("The filter names another company.");
      }
    } else if (key === "$and" || key === "$or" || key === "$nor") {
      refuseForeignFilter(value, companyId);
    }
  }
}

function ownFilter(filter: Doc, companyId: string): Doc {
  refuseForeignFilter(filter, companyId);
  return { ...filter, tenantId: companyFilter(companyId) };
}

function frameFor(model: string, isWrite: boolean): CompanyFrame {
  const frame = companyFrame();
  if (!frame) throw new NoCompanyError(model);
  if ("across" in frame && isWrite && !frame.mayWrite) {
    throw new ForeignCompanyError(
      `${model}: "${frame.across}" may only read across companies.`
    );
  }
  return frame;
}

/** The company of a new document; null across companies. */
function companyOfNew(doc: Doc, frame: CompanyFrame, model: string): string {
  const named = doc.tenantId;
  if ("across" in frame) {
    if (typeof named !== "string" || !named) {
      throw new NoCompanyError(`New ${model}`);
    }
    return named;
  }
  if (named != null && named !== frame.companyId) {
    throw new ForeignCompanyError(`New ${model} for another company.`);
  }
  return frame.companyId;
}

/**
 * An update with `tenantId` out of it: it never changes. With an upsert the
 * new document gets it.
 */
function ownUpdate(
  update: unknown,
  frame: CompanyFrame,
  isUpsert: boolean,
  model: string
): Doc {
  if (Array.isArray(update)) {
    throw new Error(`${model}: updates as a pipeline are not supported.`);
  }
  const own = "companyId" in frame ? frame.companyId : null;
  const next: Doc = {};
  for (const [key, value] of Object.entries((update ?? {}) as Doc)) {
    if (key === "tenantId") {
      if (value !== own) throw changesCompany(model);
      continue;
    }
    if (!key.startsWith("$") || !isPlain(value)) {
      next[key] = value;
      continue;
    }
    if (
      key === "$rename" &&
      Object.values(value).some((target) => target === "tenantId")
    ) {
      throw changesCompany(model);
    }
    if ("tenantId" in value) {
      const { tenantId, ...rest } = value;
      const isSame = key === "$set" || key === "$setOnInsert";
      if (!isSame || tenantId !== own) throw changesCompany(model);
      if (Object.keys(rest).length) next[key] = rest;
      continue;
    }
    next[key] = value;
  }
  if (isUpsert) {
    if (!own) throw new NoCompanyError(`New ${model}`);
    next.$setOnInsert = {
      ...((next.$setOnInsert as Doc | undefined) ?? {}),
      tenantId: own,
    };
  }
  return next;
}

const changesCompany = (model: string) =>
  new ForeignCompanyError(`${model}: the company of a document never changes.`);

/** One operation of `bulkWrite`, changed in place. */
function ownOperation(operation: Doc, frame: CompanyFrame, model: string) {
  const [kind] = Object.keys(operation);
  const entry = operation[kind] as Doc | undefined;
  if (!entry) throw new Error(`${model}: empty operation`);
  if (kind === "insertOne") {
    const document = entry.document as Doc;
    document.tenantId = companyOfNew(document, frame, model);
    return;
  }
  if ("companyId" in frame) {
    entry.filter = ownFilter((entry.filter ?? {}) as Doc, frame.companyId);
  }
  if (kind === "updateOne" || kind === "updateMany") {
    entry.update = ownUpdate(entry.update, frame, !!entry.upsert, model);
  } else if (kind === "replaceOne") {
    const replacement = entry.replacement as Doc;
    replacement.tenantId = companyOfNew(replacement, frame, model);
  } else if (kind !== "deleteOne" && kind !== "deleteMany") {
    throw new Error(`${model}: ${kind} is not supported.`);
  }
}

/** Stages that would have to come first, write elsewhere or skip the filter. */
const REFUSED_STAGES = [
  "$out",
  "$merge",
  "$geoNear",
  "$search",
  "$searchMeta",
  "$vectorSearch",
  "$collStats",
  "$indexStats",
  "$changeStream",
];

const belongsToCompany = (collection: unknown): boolean => {
  const known = ownership.get(String(collection));
  if (!known) throw new Error(`Aggregate: unknown collection "${collection}"`);
  return known === "company";
};

/**
 * The same pipeline, but each collection it reads from is filtered. `isOwn`:
 * does the collection it starts with belong to a company?
 */
export function ownPipeline(
  pipeline: readonly Doc[],
  companyId: string,
  isOwn: boolean
): Doc[] {
  const filter = { tenantId: companyFilter(companyId) };
  const stages = pipeline.map((stage) => {
    const [name] = Object.keys(stage);
    const value = stage[name];
    if (REFUSED_STAGES.includes(name)) {
      throw new Error(`Aggregate: ${name} is not supported.`);
    }
    if (name === "$match") {
      if (isOwn) refuseForeignFilter(value, companyId);
      return stage;
    }
    if (name === "$lookup") {
      const lookup = value as Doc;
      return {
        $lookup: {
          ...lookup,
          pipeline: ownPipeline(
            (lookup.pipeline as Doc[] | undefined) ?? [],
            companyId,
            belongsToCompany(lookup.from)
          ),
        },
      };
    }
    if (name === "$unionWith") {
      const union = (
        typeof value === "string" ? { coll: value } : value
      ) as Doc;
      return {
        $unionWith: {
          ...union,
          pipeline: ownPipeline(
            (union.pipeline as Doc[] | undefined) ?? [],
            companyId,
            belongsToCompany(union.coll)
          ),
        },
      };
    }
    if (name === "$graphLookup") {
      const lookup = value as Doc;
      if (!belongsToCompany(lookup.from)) return stage;
      const restrict = (lookup.restrictSearchWithMatch ?? {}) as Doc;
      return {
        $graphLookup: {
          ...lookup,
          restrictSearchWithMatch: ownFilter(restrict, companyId),
        },
      };
    }
    if (name === "$facet") {
      return {
        $facet: Object.fromEntries(
          Object.entries(value as Record<string, Doc[]>).map(
            // Starts with documents that are filtered already.
            ([key, stagesOfKey]) => [
              key,
              ownPipeline(stagesOfKey, companyId, false),
            ]
          )
        ),
      };
    }
    return stage;
  });
  return isOwn ? [{ $match: filter }, ...stages] : stages;
}

/** What the plugin uses of a document in memory. */
interface StoredDoc {
  isNew: boolean;
  $where?: Doc;
  tenantId?: string;
  isModified(path: string): boolean;
}

const nameOf = (model: unknown): string =>
  (model as { modelName?: string } | null)?.modelName ?? "Document";

export function companyPlugin(schema: Schema<any>): void {
  schema.add({
    tenantId: {
      type: String,
      immutable: true,
      // Only for new documents: Mongoose keeps an immutable field as stored.
      default: () => {
        const frame = companyFrame();
        return frame && "companyId" in frame ? frame.companyId : undefined;
      },
    },
  } as any);

  const query = { query: true, document: false } as const;

  schema.pre([...READS, ...DELETES] as any, query, function (this: any) {
    const read = this as Query<unknown, unknown> & { op: string };
    const frame = frameFor(
      nameOf(read.model),
      (DELETES as readonly string[]).includes(read.op)
    );
    if ("companyId" in frame) {
      read.setQuery(ownFilter(read.getQuery() as Doc, frame.companyId));
    }
  });

  schema.pre(UPDATES as any, query, function (this: any) {
    const change = this as Query<unknown, unknown>;
    const model = nameOf(change.model);
    const frame = frameFor(model, true);
    const isUpsert = !!change.getOptions().upsert;
    change.setUpdate(
      ownUpdate(change.getUpdate(), frame, isUpsert, model) as any
    );
    if ("companyId" in frame) {
      change.setQuery(ownFilter(change.getQuery() as Doc, frame.companyId));
    }
  });

  schema.pre(REPLACES as any, query, function (this: any) {
    const change = this as Query<unknown, unknown>;
    const model = nameOf(change.model);
    const frame = frameFor(model, true);
    const document = { ...(change.getUpdate() as Doc) };
    // Mongoose has made it an update of the whole document already.
    if (Object.keys(document).some((key) => key.startsWith("$"))) {
      throw new Error(`${model}: replacing needs a whole document.`);
    }
    document.tenantId = companyOfNew(document, frame, model);
    change.setUpdate(document as any);
    if ("companyId" in frame) {
      change.setQuery(ownFilter(change.getQuery() as Doc, frame.companyId));
    }
  });

  schema.pre("estimatedDocumentCount", function () {
    throw new Error("estimatedDocumentCount counts every company.");
  });

  schema.pre("aggregate", function (this: Aggregate<unknown>) {
    const frame = frameFor(nameOf(this.model()), false);
    if (!("companyId" in frame)) return;
    const pipeline = this.pipeline() as unknown as Doc[];
    pipeline.splice(
      0,
      pipeline.length,
      ...ownPipeline(pipeline, frame.companyId, true)
    );
  });

  schema.pre("save", function (this: any) {
    const doc = this as StoredDoc;
    const model = nameOf((this as { constructor: unknown }).constructor);
    const frame = frameFor(model, true);
    if (doc.isNew) {
      doc.tenantId = companyOfNew(doc as unknown as Doc, frame, model);
      return;
    }
    if (doc.isModified("tenantId")) throw changesCompany(model);
    if (!("companyId" in frame)) return;
    if (doc.tenantId != null && doc.tenantId !== frame.companyId) {
      throw new ForeignCompanyError(`${model} of another company.`);
    }
    // Also if it was loaded without the field.
    doc.$where = {
      ...(doc.$where ?? {}),
      tenantId: companyFilter(frame.companyId),
    };
  });

  schema.pre("insertMany", function (
    this: unknown,
    next: () => void,
    docs: Doc | Doc[]
  ) {
    const model = nameOf(this);
    const frame = frameFor(model, true);
    for (const doc of Array.isArray(docs) ? docs : [docs]) {
      doc.tenantId = companyOfNew(doc, frame, model);
    }
    next();
  } as any);

  schema.pre(
    "bulkWrite" as any,
    function (this: unknown, next: () => void, operations: Doc[]) {
      const model = nameOf(this);
      const frame = frameFor(model, true);
      for (const operation of operations) ownOperation(operation, frame, model);
      next();
    } as any
  );
}
