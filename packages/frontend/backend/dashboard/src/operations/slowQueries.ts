/**
 * Measures every query of the models (db/utils/defineModel.ts puts this on).
 * Kept are the name of the model, the kind of query and how long it took;
 * never what was asked for or found. Server only.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { Schema } from "mongoose";

export interface SlowQuery {
  /** „Submit.find“ */
  name: string;
  ms: number;
}

const STANDARD_MS = 500;
/** From when on a query is slow; `SLOW_QUERY_MS` changes it. */
export const slowFrom = (): number => {
  const ms = Number(process.env.SLOW_QUERY_MS);
  return ms > 0 ? ms : STANDARD_MS;
};

// One per process, like the frame of the company: development loads modules
// again after a change.
const KEY = Symbol.for("synergie.slowQueries");
const holder = globalThis as unknown as Record<
  symbol,
  AsyncLocalStorage<SlowQuery[]> | undefined
>;
const storage = (holder[KEY] ??= new AsyncLocalStorage<SlowQuery[]>());

/** Everything slow that `work` asked goes into `found`. */
export const collectSlowQueries = <T>(
  found: SlowQuery[],
  work: () => Promise<T>
): Promise<T> => storage.run(found, work);

export function noteQuery(name: string, ms: number): void {
  if (ms < slowFrom()) return;
  const rounded = Math.round(ms);
  console.warn("SLOW_QUERY", name, rounded);
  storage.getStore()?.push({ name, ms: rounded });
}

const QUERIES = [
  "find",
  "findOne",
  "countDocuments",
  "distinct",
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "deleteOne",
  "deleteMany",
  "findOneAndDelete",
] as const;

const startedAt = new WeakMap<object, number>();

const start = function (this: object) {
  startedAt.set(this, performance.now());
};
const passed = (query: object): number | null => {
  const start = startedAt.get(query);
  startedAt.delete(query);
  return start === undefined ? null : performance.now() - start;
};

export function measureQueries(schema: Schema<any>): void {
  const query = { query: true, document: false } as const;
  schema.pre(QUERIES as any, query, start);
  schema.post(QUERIES as any, query, function (this: any) {
    const ms = passed(this);
    if (ms !== null) noteQuery(`${this.model?.modelName}.${this.op}`, ms);
  });
  schema.pre("aggregate", start);
  schema.post("aggregate", function (this: any) {
    const ms = passed(this);
    if (ms !== null) noteQuery(`${this.model()?.modelName}.aggregate`, ms);
  });
}
