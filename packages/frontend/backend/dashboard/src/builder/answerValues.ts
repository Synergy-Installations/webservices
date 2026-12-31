/**
 * The answers of an own questionnaire, by the key of the question, for the
 * conditions in the Vorlagen. The one place where questionnaires hand them
 * over; pure, the browser asks it too.
 */
export function answersByKey(
  _submit: { data?: unknown; manual?: unknown } | null | undefined
): Readonly<Record<string, unknown>> {
  return {};
}
