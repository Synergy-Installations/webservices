import type { FailureKind } from "./failureKinds";

/**
 * Keeps for the Fehlerbericht that something went wrong. Never throws and
 * changes nothing for the user: the work itself went on or said so already.
 * The rest is loaded only then, so that a form of the website still works
 * without the database.
 */
export async function noteFailure(
  kind: FailureKind,
  error: unknown,
  submitId?: string | null
): Promise<void> {
  try {
    const { storeFailure } = await import("./failures");
    await storeFailure(kind, error, submitId);
  } catch (problem) {
    console.error("FAILURE_NOT_NOTED", kind, problem);
  }
}
