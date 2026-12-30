import type { DeletionStep } from "../platform/deletionStep";

/**
 * Tasks and extra work of an Anfrage that go when it is deleted.
 * Add with `deleteBy(Model)`.
 */
export const ORDER_DELETION: readonly DeletionStep[] = [];
