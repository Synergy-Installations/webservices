/**
 * The company the data belongs to. There is only one today; every new
 * collection stores it, so that a second one would not need a migration.
 */
export const TENANT_ID = "synergie";

/** Field for the Mongoose schema of a new collection. */
export const tenantField = {
  type: String,
  required: true,
  default: TENANT_ID,
  immutable: true,
} as const;
