import type { DeletionStep } from "../platform/deletionStep";

/**
 * Invoices and closing data of an Anfrage that go when it is deleted.
 * Add with `deleteBy(Model)`.
 */
export const CLOSING_DELETION: readonly DeletionStep[] = [];
