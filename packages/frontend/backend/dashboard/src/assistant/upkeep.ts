/**
 * Once an hour for every company (trigger/automations.ts): conversations
 * that still follow an older rule, and files nobody has sorted. Server only.
 */
import { dropUnsorted, keepPlaced } from "./dashboard/uploads";
import { applyKeeping } from "./keepingStore";

const WORK: Record<string, () => Promise<unknown>> = {
  keeping: () => applyKeeping(),
  placedFiles: keepPlaced,
  unsortedFiles: () => dropUnsorted(),
};

/** If one fails, the others still get their turn. */
export async function assistantUpkeep(): Promise<void> {
  const failed: unknown[] = [];
  for (const [name, work] of Object.entries(WORK)) {
    try {
      await work();
    } catch (error) {
      console.error("ASSISTANT_UPKEEP_FAILED", name, error);
      failed.push(error);
    }
  }
  if (failed.length) throw failed[0];
}
