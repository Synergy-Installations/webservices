/**
 * Is this the sample project of the company of the frame? For routes that do
 * not run below `submits/[id]` but name a project all the same: an
 * appointment, a task, the cards of the assistant. Server only.
 */
import { isDocumentId } from "../platform/inputs";
import Submit from "../db/models/submit";

export const isSampleProject = async (submitId: unknown): Promise<boolean> =>
  isDocumentId(submitId) &&
  !!(await Submit.exists({ _id: submitId, isSample: true }));
