/** Text of the question before deleting; says when it is the current step. */
export function stepDeleteQuestion(
  title: string | null | undefined,
  isCurrent: boolean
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
      "Das ist der aktuelle Schritt: Danach hat die Anfrage keinen aktuellen Schritt mehr, bis ein anderer markiert ist."
    );
  }
  return lines.join("\n\n");
}
