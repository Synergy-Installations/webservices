/** Text of the question before deleting; says when it is the current step. */
export function stepDeleteQuestion(
  title: string | null | undefined,
  isCurrent: boolean,
): string {
  const name = title?.trim();
  const lines = [
    name
      ? `Schritt „${name}“ wirklich löschen?`
      : "Diesen Schritt wirklich löschen?",
    "Alle Nachrichten und Dateien in diesem Schritt werden mit gelöscht. Das lässt sich nicht rückgängig machen.",
  ];
  if (isCurrent) {
    lines.push(
      "Das ist der aktuelle Schritt: Danach hat die Anfrage keinen aktuellen Schritt mehr, bis ein anderer markiert ist.",
    );
  }
  return lines.join("\n\n");
}

/**
 * What to tell after a failed delete: the server's reason (e.g. no right),
 * else a general hint. "Not found" means someone else deleted it already.
 */
export function stepDeleteError(error: unknown): string {
  const message = (error as { data?: { error?: unknown } } | null)?.data?.error;
  return typeof message === "string" && message !== "Not found"
    ? message
    : "Der Schritt konnte nicht gelöscht werden. Bitte die Seite neu laden.";
}
