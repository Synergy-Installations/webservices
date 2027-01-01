import type { KeepingQuestion } from "@com.synergy/frontend-backend-dashboard/assistant/keeping";
import { json } from "./_auth";

/**
 * Something would be kept shorter than before, and so many conversations go
 * at once: the page asks, and sends the number along the next time.
 */
export function askFirst(count: number): Response {
  const question: KeepingQuestion = { code: "CONFIRM_SHORTER", count };
  return json(
    {
      success: false,
      error: "Bitte bestätigen: Gespräche werden kürzer behalten.",
      ...question,
    },
    409
  );
}
