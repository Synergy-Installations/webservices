import mongoose, { Model, Schema } from "mongoose";

/**
 * Register a Mongoose model in a hot-reload-safe way.
 *
 * The usual `mongoose.models.X || mongoose.model("X", schema)` keeps the
 * *first* compiled schema for the lifetime of the dev server. After a schema
 * change Mongoose then silently strips the new fields from every write (strict
 * mode) until `pnpm dev` is restarted. In development we therefore replace
 * the model on every module evaluation; in production the module is evaluated
 * once, so the cached model is reused as before.
 */
export function defineModel<T>(
  name: string,
  schema: Schema<T>,
  collection?: string
  // Loosely typed on purpose — same as the previous
  // `mongoose.models.X || mongoose.model(...)` pattern, so existing callers
  // keep compiling unchanged.
): Model<any> {
  if (process.env.NODE_ENV !== "production" && mongoose.models[name]) {
    mongoose.deleteModel(name);
  }
  return mongoose.models[name] ?? mongoose.model<T>(name, schema, collection);
}
