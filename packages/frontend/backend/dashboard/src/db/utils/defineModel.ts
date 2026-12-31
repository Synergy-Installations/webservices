import mongoose, { Model, Schema } from "mongoose";
import { measureQueries } from "../../operations/slowQueries";
import { companyPlugin, noteOwnership } from "./companyPlugin";

/**
 * Whose documents are these? "company": each document belongs to one company,
 * and every access is limited to the company of the frame
 * (platform/companyContext.ts). "everyone": people, the companies themselves
 * and counters without content; the caller has to look after the rights.
 */
export type BelongsTo = "company" | "everyone";

const withPlugin = new WeakSet<Schema>();
const isMeasured = new WeakSet<Schema>();

/**
 * Register a Mongoose model in a hot-reload-safe way.
 *
 * The usual `mongoose.models.X || mongoose.model("X", schema)` keeps the
 * *first* compiled schema for the lifetime of the dev server. After a schema
 * change Mongoose then silently strips the new fields from every write (strict
 * mode) until `pnpm dev` is restarted. In development we therefore replace
 * the model on every module evaluation; in production the module is evaluated
 * once, so the cached model is reused as before.
 *
 * All models are made here (test: models/__tests__/ownership.test.ts).
 */
export function defineModel<T>(
  name: string,
  belongsTo: BelongsTo,
  schema: Schema<T>,
  collection?: string
  // Loosely typed on purpose — same as the previous
  // `mongoose.models.X || mongoose.model(...)` pattern, so existing callers
  // keep compiling unchanged.
): Model<any> {
  if (process.env.NODE_ENV !== "production" && mongoose.models[name]) {
    mongoose.deleteModel(name);
  }
  if (!isMeasured.has(schema as Schema)) {
    isMeasured.add(schema as Schema);
    measureQueries(schema as Schema);
  }
  if (belongsTo === "company" && !withPlugin.has(schema as Schema)) {
    withPlugin.add(schema as Schema);
    companyPlugin(schema as Schema);
  }
  const model =
    mongoose.models[name] ?? mongoose.model<T>(name, schema, collection);
  noteOwnership(model.collection.collectionName, belongsTo);
  return model;
}
