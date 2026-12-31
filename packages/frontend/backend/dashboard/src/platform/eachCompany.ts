/**
 * Background tasks run once for every company, each in its own frame. If it
 * fails for one, the others still get their turn. Server only.
 */
import { noteOperations } from "../operations/notes";
import { companyIds } from "./companies";
import { runAsCompany } from "./companyContext";
import type { CompanyState } from "./companyRules";
import { isOperatorId } from "./tenant";

export interface CompanyRun<T> {
  companyId: string;
  result: T;
}

/**
 * Runs `work` for the operator and every other company in one of these
 * states, one after the other. Throws at the end if it failed anywhere, so
 * that the task counts as failed and shows up; `work` must therefore stand
 * being repeated.
 */
export async function forEachCompany<T>(
  task: string,
  work: (companyId: string) => Promise<T>,
  states: readonly CompanyState[] = ["active"]
): Promise<CompanyRun<T>[]> {
  const done: CompanyRun<T>[] = [];
  const failed: { companyId: string; error: unknown }[] = [];
  for (const companyId of await companyIds(states)) {
    try {
      const result = await runAsCompany(companyId, () => work(companyId));
      done.push({ companyId, result });
    } catch (error) {
      console.error("COMPANY_TASK_FAILED", task, companyId, error);
      await runAsCompany(companyId, () =>
        noteOperations([{ kind: "background", name: task }])
      );
      failed.push({ companyId, error });
    }
  }
  if (failed.length) {
    // The operator alone: its own error, as before there were companies.
    if (failed.length === 1 && isOperatorId(failed[0].companyId)) {
      throw failed[0].error;
    }
    // Why, is in the log above.
    throw new Error(
      `${task} failed for ${failed.map(({ companyId }) => companyId).join(", ")}`
    );
  }
  return done;
}
