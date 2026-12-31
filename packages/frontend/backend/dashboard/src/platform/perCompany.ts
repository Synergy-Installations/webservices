/**
 * What is there once per company: documents with a fixed `_id` (settings,
 * counters) and values kept in memory. Server only.
 */
import { currentCompanyId } from "./companyContext";
import { isOperatorId } from "./tenant";

/**
 * `_id` of such a document for the company of the frame. The operator keeps
 * the plain one („features“), so nothing has to be moved; the others get
 * „features:<firma>“.
 */
export function ownDocumentId(
  id: string,
  companyId: string = currentCompanyId()
): string {
  return isOperatorId(companyId) ? id : `${id}:${companyId}`;
}

/** A value kept in memory for each company; only ever the one of the frame. */
export class PerCompany<T> {
  private values = new Map<string, T>();

  get(): T | undefined {
    return this.values.get(currentCompanyId());
  }

  set(value: T): void {
    this.values.set(currentCompanyId(), value);
  }

  /** Forgets the value of this company. */
  clear(): void {
    this.values.delete(currentCompanyId());
  }
}
