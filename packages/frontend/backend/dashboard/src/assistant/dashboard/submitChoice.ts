/**
 * Buttons to choose the Anfrage for files that wait in the browser — pure, for
 * the tool that offers them and the window that shows them.
 */
import { isDocumentId, isObject, readText } from "../../platform/inputs";
import type { AssistantCard } from "../events";

export const SUBMIT_CHOICE = "submitChoice";

export interface SubmitOption {
  submitId: string;
  title: string;
}

/** The buttons of such a card; none if it is another one. */
export const submitOptions = ({ kind, data }: AssistantCard): SubmitOption[] =>
  kind === SUBMIT_CHOICE && Array.isArray(data.options)
    ? data.options.flatMap((option) =>
        isObject(option) && isDocumentId(option.submitId)
          ? [{ submitId: option.submitId, title: readText(option.title) }]
          : []
      )
    : [];
