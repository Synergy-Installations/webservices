/**
 * The answers of an own questionnaire, by the key of the question, for the
 * conditions in the Vorlagen. The one place where questionnaires hand them
 * over; pure, the browser asks it too.
 */
import { plainAnswersOfData } from "../forms/submitData";

export const answersByKey = (
  submit: { data?: unknown; manual?: unknown } | null | undefined
): Readonly<Record<string, unknown>> => plainAnswersOfData(submit?.data);
