/** The sentence the server sent with a refused change, or a general one. */
export function answerText(
  error: unknown,
  fallback = "Das hat nicht geklappt. Bitte noch einmal versuchen."
): string {
  const text = (error as { data?: { error?: unknown } } | null)?.data?.error;
  // Sentences for people have a space and end like one.
  return typeof text === "string" && /\s.*[.!?]$/.test(text) ? text : fallback;
}
