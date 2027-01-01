/**
 * A small MongoDB in memory for tests about concurrent bookings: the real
 * models with their real unique indexes, and transactions that see a snapshot,
 * undo everything on an error and run again after a write conflict. Only the
 * calls and operators the tests use; anything else throws.
 */
import mongoose, { Model } from "mongoose";
import { vi } from "vitest";
import Company from "../../db/models/company";

type Doc = Record<string, any>;
interface Pending {
  model: string;
  id: string;
  /** Null: deleted. */
  doc: Doc | null;
}

class DuplicateKey extends Error {
  code = 11000;
}
class WriteConflict extends Error {}

const plain = (value: any): any =>
  value instanceof mongoose.Types.ObjectId
    ? String(value)
    : value instanceof Date
      ? value.getTime()
      : value;
const equals = (a: any, b: any) => plain(a) === plain(b);
const copy = (given: any): any => {
  // The driver stores a Map as an object, too.
  const value = given instanceof Map ? Object.fromEntries(given) : given;
  return value instanceof mongoose.Types.ObjectId ||
    value instanceof mongoose.mongo.Binary ||
    Buffer.isBuffer(value)
    ? value
    : typeof value?.toObject === "function"
      ? // A list or document that Mongoose made of an update.
        copy(value.toObject())
      : value instanceof Date
        ? new Date(value)
        : Array.isArray(value)
          ? // Lists of Mongoose would make lists of their own again.
            Array.from(value, copy)
          : typeof value?.toBSON === "function"
            ? // A part of a document, as the driver would store it.
              copy(value.toBSON())
            : value && typeof value === "object"
              ? Object.fromEntries(
                  Object.entries(value).map(([key, entry]) => [
                    key,
                    copy(entry),
                  ])
                )
              : value;
};

function valuesAt(doc: Doc, path: string): any[] {
  return path.split(".").reduce<any[]>(
    (values, part) =>
      values.flatMap((value) => {
        const next = value?.[part];
        return next === undefined
          ? []
          : Array.isArray(next)
            ? [next, ...next]
            : [next];
      }),
    [doc]
  );
}

/** The values an index has for a path, `null` without any. */
const keysAt = (doc: Doc, path: string): any[] => {
  const values = path.includes(".")
    ? valuesAt(doc, path).filter((value) => !Array.isArray(value))
    : [doc[path]];
  return values.length ? values : [undefined];
};

const OPERATORS: Record<string, (values: any[], wanted: any) => boolean> = {
  $in: (values, list) =>
    // As in MongoDB: null also finds documents without the field.
    (!values.length && list.includes(null)) ||
    values.some((v) => list.some((entry: any) => equals(v, entry))),
  $nin: (values, list) => !OPERATORS.$in(values, list),
  $eq: (values, wanted) => values.some((v) => equals(v, wanted)),
  // As in MongoDB: a missing field counts as null.
  $ne: (values, wanted) =>
    !(wanted === null && !values.length) &&
    !values.some((v) => equals(v, wanted)),
  $gt: (values, wanted) => values.some((v) => plain(v) > plain(wanted)),
  $gte: (values, wanted) => values.some((v) => plain(v) >= plain(wanted)),
  $lt: (values, wanted) => values.some((v) => plain(v) < plain(wanted)),
  $lte: (values, wanted) => values.some((v) => plain(v) <= plain(wanted)),
  $exists: (values, wanted) => values.length > 0 === wanted,
  $type: (values, wanted) =>
    values.some((v) =>
      wanted === "date"
        ? v instanceof Date
        : wanted === "objectId"
          ? v instanceof mongoose.Types.ObjectId
          : typeof v === wanted
    ),
  $not: (values, wanted) => !test(values, wanted),
  $all: (values, list) => list.every((entry: any) => test(values, entry)),
  $elemMatch: (values, wanted) =>
    values.some(
      (v) =>
        v &&
        !Array.isArray(v) &&
        (isOperators(wanted)
          ? test([v], wanted)
          : typeof v === "object" && matches(v, wanted))
    ),
  $regex: (values, wanted) =>
    values.some((value) => typeof value === "string" && wanted.test(value)),
};

/** What a value has to be; `$or` and `$and` join whole filters instead. */
const isOperators = (value: any) =>
  !!value &&
  Object.getPrototypeOf(value) === Object.prototype &&
  Object.keys(value).some(
    (key) => key.startsWith("$") && key !== "$or" && key !== "$and"
  );

function test(values: any[], wanted: any): boolean {
  if (wanted instanceof RegExp) return OPERATORS.$regex(values, wanted);
  if (!isOperators(wanted)) {
    return wanted === null
      ? !values.length || values.includes(null)
      : values.some((value) => equals(value, wanted));
  }
  if ("$regex" in wanted) {
    const { $regex, $options, ...rest } = wanted;
    const pattern = new RegExp($regex, $options);
    return (
      OPERATORS.$regex(values, pattern) &&
      (!Object.keys(rest).length || test(values, rest))
    );
  }
  return Object.entries(wanted).every(([name, operand]) => {
    if (!OPERATORS[name]) throw new Error(`memoryDb: ${name} is missing`);
    return OPERATORS[name](values, operand);
  });
}

export const matches = (doc: Doc, filter: Doc = {}): boolean =>
  Object.entries(filter).every(([key, wanted]) =>
    key === "$or"
      ? wanted.some((entry: Doc) => matches(doc, entry))
      : key === "$and"
        ? wanted.every((entry: Doc) => matches(doc, entry))
        : test(valuesAt(doc, key), wanted)
  );

/** Only the fields a query asks for, or all but those it leaves out. */
function project(doc: Doc, projection: Doc | undefined): Doc {
  const paths = Object.entries(projection ?? {}).filter(
    ([, value]) => typeof value === "number" || typeof value === "boolean"
  );
  if (!paths.length) return copy(doc);
  const pick = (value: any, parts: string[]): any => {
    if (!parts.length || value === undefined) return copy(value);
    if (Array.isArray(value)) return value.map((entry) => pick(entry, parts));
    if (!value || typeof value !== "object") return undefined;
    const next = pick(value[parts[0]], parts.slice(1));
    return next === undefined ? {} : { [parts[0]]: next };
  };
  const merge = (a: any, b: any): any =>
    Array.isArray(a) && Array.isArray(b)
      ? a.map((entry, index) => merge(entry, b[index]))
      : isPlain(a) && isPlain(b)
        ? Object.fromEntries(
            Array.from(
              new Set([...Object.keys(a), ...Object.keys(b)]),
              (key) => [
                key,
                key in a && key in b
                  ? merge(a[key], b[key])
                  : (a[key] ?? b[key]),
              ]
            )
          )
        : a;
  if (paths.some(([, value]) => value)) {
    return paths
      .filter(([, value]) => value)
      .reduce<Doc>(
        (result, [path]) => merge(result, pick(doc, path.split("."))),
        projection?._id === 0 ? {} : { _id: doc._id }
      );
  }
  const rest = copy(doc);
  for (const [path] of paths) {
    const parts = path.split(".");
    const last = parts.pop() as string;
    const holder = parts.reduce((at, part) => at?.[part], rest);
    if (holder) delete holder[last];
  }
  return rest;
}

const isPlain = (value: any): boolean =>
  !!value && Object.getPrototypeOf(value) === Object.prototype;

/** `list.$[entry].field`: only `$set` of a field of the entries that fit. */
function setInEntries(
  doc: Doc,
  path: string,
  value: unknown,
  arrayFilters: Doc[]
): void {
  const [, list, name, field] = /^(\w+)\.\$\[(\w+)\]\.(\w+)$/.exec(path)!;
  const wanted = arrayFilters.find((filter) =>
    Object.keys(filter).every((key) => key.startsWith(`${name}.`))
  )!;
  for (const entry of doc[list] ?? []) {
    if (matches({ [name]: entry }, wanted)) entry[field] = copy(value);
  }
}

function applyUpdate(
  doc: Doc,
  update: Doc,
  arrayFilters: Doc[] = [],
  filter: Doc = {}
): Doc {
  const next = copy(doc);
  for (const [operator, fields] of Object.entries(update)) {
    for (const [path, value] of Object.entries(fields as Doc)) {
      if (operator === "$set" && path.includes(".$[")) {
        setInEntries(next, path, value, arrayFilters);
        continue;
      }
      const parts = positions(next, path, filter);
      const last = parts.pop() as string;
      const target = parts.reduce((at, part) => (at[part] ??= {}), next);
      if (operator === "$set") target[last] = copy(value);
      else if (operator === "$unset") delete target[last];
      else if (operator === "$inc") target[last] = (target[last] ?? 0) + value;
      else if (operator === "$max") {
        const known = target[last];
        if (known === undefined || plain(value) > plain(known)) {
          target[last] = copy(value);
        }
      } else if (operator === "$push" || operator === "$addToSet") {
        const added = (value?.$each ?? [value]).map(copy);
        const known = target[last] ?? [];
        target[last] = [
          ...known,
          ...(operator === "$push"
            ? added
            : added.filter(
                (entry: any) => !known.some((had: any) => equals(had, entry))
              )),
        ];
      } else if (operator === "$pull") {
        target[last] = (target[last] ?? []).filter((entry: any) =>
          isPlain(value) ? !matches(entry, value) : !equals(entry, value)
        );
      } else if (operator !== "$setOnInsert") {
        throw new Error(`memoryDb: ${operator} is missing`);
      }
    }
  }
  return next;
}

/** `tasks.$.done`: the entry of the list the filter has found. */
function positions(doc: Doc, path: string, filter: Doc): string[] {
  const parts = path.split(".");
  const at = parts.indexOf("$");
  if (at < 0) return parts;
  const list = parts.slice(0, at).join(".");
  const [entries] = valuesAt(doc, list);
  const own = Object.entries(filter).flatMap(([key, wanted]) =>
    key === list && wanted?.$elemMatch
      ? [wanted.$elemMatch]
      : key.startsWith(`${list}.`)
        ? [{ [key.slice(list.length + 1)]: wanted }]
        : []
  );
  const index = (entries as Doc[]).findIndex((entry) =>
    own.every((condition) => matches(entry, condition))
  );
  parts[at] = String(index);
  return parts;
}

const isPath = (value: unknown): value is string =>
  typeof value === "string" && value.startsWith("$");
const read = (doc: Doc, value: unknown) =>
  isPath(value) ? valuesAt(doc, value.slice(1))[0] : value;

function aggregated(docs: Doc[], pipeline: Doc[]): Doc[] {
  return pipeline.reduce<Doc[]>((rows, stage) => {
    const [[name, wanted]] = Object.entries(stage);
    if (name === "$match") return rows.filter((row) => matches(row, wanted));
    if (name === "$limit") return rows.slice(0, wanted);
    if (name === "$sort") {
      const [[key, direction]] = Object.entries(wanted) as [string, number][];
      return [...rows].sort(
        (a, b) => (plain(a[key]) < plain(b[key]) ? -1 : 1) * direction
      );
    }
    if (name !== "$group") throw new Error(`memoryDb: ${name} is missing`);
    const { _id, ...fields } = wanted;
    const groups = new Map<unknown, Doc[]>();
    for (const row of rows) {
      const key = plain(read(row, _id));
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    return Array.from(groups.values()).map((group) => ({
      _id: read(group[0], _id),
      ...Object.fromEntries(
        Object.entries(fields as Doc).map(([field, value]) => {
          const [[operator, path]] = Object.entries(value as Doc);
          const values = group.map((row) => read(row, path));
          if (operator === "$sum") {
            return [field, values.reduce((sum, v) => sum + (v ?? 0), 0)];
          }
          if (operator !== "$max") {
            throw new Error(`memoryDb: ${operator} is missing`);
          }
          return [
            field,
            values.reduce((max, v) => (plain(v) > plain(max) ? v : max)),
          ];
        })
      ),
    }));
  }, docs);
}

class Session {
  hasEnded = false;
  active = false;
  snapshot = new Map<string, Map<string, Doc>>();
  pending: Pending[] = [];

  constructor(private db: MemoryDb) {}

  inTransaction = () => this.active;

  async withTransaction(run: () => Promise<unknown>) {
    for (let attempt = 0; ; attempt++) {
      this.active = true;
      this.pending = [];
      this.snapshot = new Map(
        Array.from(this.db.data, ([name, docs]) => [name, new Map(docs)])
      );
      this.db.running.add(this);
      try {
        const result = await run();
        for (const { model, id, doc } of this.pending) {
          if (doc) this.db.of(model).set(id, doc);
          else this.db.of(model).delete(id);
        }
        return result;
      } catch (error) {
        if (!(error instanceof WriteConflict) || attempt > 200) throw error;
      } finally {
        this.active = false;
        this.db.running.delete(this);
      }
      await tick();
    }
  }

  async endSession() {
    this.hasEnded = true;
  }
}

/** Every call gives way to the others, as a network call would. */
const tick = () => new Promise((resolve) => setImmediate(resolve));

export class MemoryDb {
  data = new Map<string, Map<string, Doc>>();
  running = new Set<Session>();

  of(model: string): Map<string, Doc> {
    const place = this.places.get(model) ?? model;
    if (!this.data.has(place)) this.data.set(place, new Map());
    return this.data.get(place)!;
  }

  /** Several models can share a collection, e.g. „settings“. */
  private places = new Map<string, string>();

  /** All documents, for assertions. */
  all = (model: Model<any>): Doc[] =>
    Array.from(this.of(model.modelName).values()).map(copy);

  clear() {
    this.data.clear();
  }

  private view(model: string, session?: Session): Map<string, Doc> {
    if (!session?.active) return this.of(model);
    const docs = new Map(session.snapshot.get(model) ?? []);
    for (const entry of session.pending) {
      if (entry.model !== model) continue;
      if (entry.doc) docs.set(entry.id, entry.doc);
      else docs.delete(entry.id);
    }
    return docs;
  }

  private write(
    model: Model<any>,
    id: string,
    doc: Doc | null,
    session?: Session
  ) {
    const name = model.collection.name;
    const others = Array.from(this.running).filter((s) => s !== session);
    const unique = model.schema
      .indexes()
      .filter(([, options]) => options?.unique)
      .map(([keys, options]) => ({
        keys: Object.keys(keys),
        only: options.partialFilterExpression as Doc | undefined,
      }));
    const clashes = (other: Doc) =>
      !!doc &&
      unique.some(
        ({ keys, only }) =>
          (!only || (matches(doc, only) && matches(other, only))) &&
          keys.every((key) =>
            keysAt(doc, key).some((value) =>
              keysAt(other, key).some((taken) => equals(value, taken))
            )
          )
      );
    if (
      others.some((other) =>
        other.pending.some(
          (entry) =>
            entry.model === name &&
            (entry.id === id || (entry.doc && clashes(entry.doc)))
        )
      ) ||
      (session?.active &&
        this.of(name).get(id) !== session.snapshot.get(name)?.get(id))
    ) {
      throw new WriteConflict();
    }
    for (const [otherId, other] of Array.from(this.view(name, session))) {
      if (otherId !== id && clashes(other)) throw new DuplicateKey();
    }
    // Committed by somebody else since the snapshot: the next try sees it.
    for (const [otherId, other] of Array.from(this.of(name))) {
      const isOwn = session?.pending.some(
        (entry) => entry.model === name && entry.id === otherId
      );
      if (session?.active && otherId !== id && !isOwn && clashes(other)) {
        throw new WriteConflict();
      }
    }
    if (session?.active) session.pending.push({ model: name, id, doc });
    else if (doc) this.of(name).set(id, doc);
    else this.of(name).delete(id);
  }

  /** The calls Mongoose makes on a collection. */
  collectionOf(model: Model<any>) {
    const name = model.collection.name;
    this.places.set(model.modelName, name);
    const find = (filter: Doc, options: any = {}): [string, Doc][] => {
      let found = Array.from(this.view(name, options?.session)).filter(
        ([, doc]) => matches(doc, filter)
      );
      const sort = Object.entries(options?.sort ?? {}) as [string, number][];
      found = found.sort(([, a], [, b]) => {
        for (const [key, direction] of sort) {
          if (plain(a[key]) < plain(b[key])) return -direction;
          if (plain(a[key]) > plain(b[key])) return direction;
        }
        return 0;
      });
      found = found.slice(options?.skip ?? 0);
      return options?.limit ? found.slice(0, options.limit) : found;
    };
    const update = (
      entries: [string, Doc][],
      change: Doc,
      session?: Session,
      arrayFilters?: Doc[],
      filter?: Doc
    ) => {
      for (const [id, doc] of entries) {
        this.write(
          model,
          id,
          applyUpdate(doc, change, arrayFilters, filter),
          session
        );
      }
      return {
        acknowledged: true,
        matchedCount: entries.length,
        modifiedCount: entries.length,
      };
    };
    /** The plain values of the filter and `$setOnInsert` go into it. */
    const upsert = (filter: Doc, change: Doc, options: any) => {
      const fromFilter = Object.fromEntries(
        Object.entries(filter).filter(
          ([key, value]) => !key.startsWith("$") && !isOperators(value)
        )
      );
      const _id = fromFilter._id ?? new mongoose.Types.ObjectId();
      const doc = applyUpdate(
        { ...fromFilter, ...(change.$setOnInsert ?? {}), _id },
        change
      );
      this.write(model, String(_id), doc, options?.session);
      return {
        acknowledged: true,
        matchedCount: 0,
        modifiedCount: 0,
        upsertedId: _id,
      };
    };
    return {
      find: (filter: Doc, options: any) => ({
        toArray: async () => {
          await tick();
          return find(filter, options).map(([, doc]) =>
            project(doc, options?.projection)
          );
        },
      }),
      countDocuments: async (filter: Doc, options: any) => {
        await tick();
        return find(filter, options).length;
      },
      distinct: async (field: string, filter: Doc, options: any) => {
        await tick();
        const values = new Map<unknown, any>();
        for (const [, doc] of find(filter, options)) {
          for (const value of valuesAt(doc, field)) {
            if (!Array.isArray(value)) values.set(plain(value), copy(value));
          }
        }
        return Array.from(values.values());
      },
      findOne: async (filter: Doc, options: any) => {
        await tick();
        const [first] = find(filter, options);
        return first ? project(first[1], options?.projection) : null;
      },
      insertOne: async (doc: Doc, options: any) => {
        await tick();
        this.write(model, String(doc._id), copy(doc), options?.session);
        return { acknowledged: true, insertedId: doc._id };
      },
      insertMany: async (docs: Doc[], options: any) => {
        for (const doc of docs) {
          await tick();
          this.write(model, String(doc._id), copy(doc), options?.session);
        }
        return {
          acknowledged: true,
          insertedCount: docs.length,
          insertedIds: docs.map((doc) => doc._id),
        };
      },
      /** Only filter, group with the largest or a sum, sort and limit. */
      aggregate: (pipeline: Doc[]) => ({
        toArray: async () => {
          await tick();
          return aggregated(
            find({}).map(([, doc]) => copy(doc)),
            pipeline
          );
        },
      }),
      updateOne: async (filter: Doc, change: Doc, options: any) => {
        await tick();
        const [first] = find(filter, options);
        if (!first && options?.upsert) return upsert(filter, change, options);
        return update(
          first ? [first] : [],
          change,
          options?.session,
          options?.arrayFilters,
          filter
        );
      },
      updateMany: async (filter: Doc, change: Doc, options: any) => {
        await tick();
        return update(
          find(filter, options),
          change,
          options?.session,
          options?.arrayFilters,
          filter
        );
      },
      /** Only `updateOne`, one after the other. */
      bulkWrite: async (operations: Doc[], options: any) => {
        await tick();
        for (const operation of operations) {
          if (!operation.updateOne) {
            throw new Error("memoryDb: bulkWrite only updates");
          }
          const { filter, update: change } = operation.updateOne;
          const [first] = find(filter, options);
          if (first) update([first], change, options?.session, [], filter);
        }
        return { ok: 1 };
      },
      findOneAndUpdate: async (filter: Doc, change: Doc, options: any) => {
        await tick();
        const [first] = find(filter, options);
        if (!first) {
          if (!options?.upsert) return null;
          const { upsertedId } = upsert(filter, change, options);
          return options.returnDocument === "after"
            ? copy(this.view(name, options.session).get(String(upsertedId))!)
            : null;
        }
        update(
          [first],
          change,
          options?.session,
          options?.arrayFilters,
          filter
        );
        return options?.returnDocument === "after"
          ? copy(this.view(name, options.session).get(first[0])!)
          : copy(first[1]);
      },
      findOneAndDelete: async (filter: Doc, options: any) => {
        await tick();
        const [first] = find(filter, options);
        if (first) this.write(model, first[0], null, options?.session);
        return first ? copy(first[1]) : null;
      },
      deleteOne: async (filter: Doc, options: any) => {
        await tick();
        const [first] = find(filter, options);
        if (first) this.write(model, first[0], null, options?.session);
        return { acknowledged: true, deletedCount: first ? 1 : 0 };
      },
      deleteMany: async (filter: Doc, options: any) => {
        await tick();
        const found = find(filter, options);
        for (const [id] of found) {
          this.write(model, id, null, options?.session);
        }
        return { acknowledged: true, deletedCount: found.length };
      },
    };
  }
}

/**
 * Puts these models on an empty database in memory. The companies are always
 * there: every mail asks how its company looks.
 */
export function useMemoryDb(models: Model<any>[]): MemoryDb {
  const db = new MemoryDb();
  for (const model of [Company, ...models]) {
    Object.assign(model.collection, db.collectionOf(model));
  }
  vi.spyOn(mongoose, "startSession").mockImplementation(
    async () => new Session(db) as any
  );
  return db;
}
