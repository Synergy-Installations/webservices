/**
 * Which database a process uses — pure, so it can be tested.
 *
 * The address in MONGODB_URI names the real database (Vercel, live and
 * preview). Working on the code must not touch it, so `pnpm dev` takes a
 * database of its own on the same server.
 */

/** Database of `pnpm dev` and `pnpm trigger:dev`. */
export const DEVELOPMENT_DATABASE = "dashboard-dev";

/**
 * 1. MONGODB_DB, if it is set — always wins, in every environment.
 * 2. `dashboard-dev` in development (NODE_ENV).
 * 3. undefined: the database in MONGODB_URI, as before.
 */
export function chooseDatabaseName(env: {
  MONGODB_DB?: string;
  NODE_ENV?: string;
}): string | undefined {
  const named = env.MONGODB_DB?.trim();
  if (named) return named;
  return env.NODE_ENV === "development" ? DEVELOPMENT_DATABASE : undefined;
}
