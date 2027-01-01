/**
 * Blocks that take their time (the assistant, other programs) have a task of
 * their own (trigger/processWork.ts). Without Trigger.dev the open page and
 * the hourly run do the same, later. Server only.
 */
import { currentCompanyId } from "../platform/companyContext";

export const TASK_ID = "process-work";

export const hasBackground = (): boolean => !!process.env.TRIGGER_SECRET_KEY;

export async function handOver(runId: string): Promise<void> {
  if (!hasBackground()) return;
  try {
    const { tasks } = await import("@trigger.dev/sdk/v3");
    await tasks.trigger(TASK_ID, { companyId: currentCompanyId(), runId });
  } catch (error) {
    // The hourly run finds it.
    console.error("PROCESS_TASK_NOT_STARTED", runId, error);
  }
}
