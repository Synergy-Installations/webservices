/** What a person may do, in words people use. Only words: no rules here. */

const listed = (parts: string[]): string =>
  parts.length < 2
    ? parts.join("")
    : `${parts.slice(0, -1).join(", ")} und ${parts[parts.length - 1]}`;

const withManaging = (text: string, assignRights: boolean): string => {
  if (!assignRights) return text || "hat noch keine Rechte";
  return text
    ? `${text} · darf Personen verwalten`
    : "darf Personen verwalten";
};

/** Rights of a member of the Anfrage itself, as they are stored. */
export function describeSubmitRights(
  rights: readonly string[] | null | undefined
): string {
  const has = (right: string) => !!rights?.includes(right);
  const can: string[] = [];
  if (has("read")) can.push("lesen");
  if (has("write")) {
    can.push("schreiben");
  } else {
    // Older entries: writing in one part only.
    if (has("write:chats")) can.push("Nachrichten schreiben");
    if (has("write:vaults")) can.push("Dateien hochladen");
  }
  const text =
    can.length === 1 && can[0] === "lesen"
      ? "kann nur lesen"
      : can.length
        ? `kann ${listed(can)}`
        : "";
  return withManaging(text, has("assignRights"));
}

/**
 * Rights of a member of a step, conversation or folder, from what
 * `contentCapabilities` says they allow.
 */
export function describeContentRights(
  can: {
    read: boolean;
    messages: boolean;
    documents: boolean;
    edit: boolean;
    assignRights: boolean;
  },
  kind: string
): string {
  const parts: string[] = [];
  if (can.read) parts.push("lesen");
  // A folder has no conversation to write in.
  if (can.messages && kind !== "vaults") parts.push("schreiben");
  if (can.documents) parts.push("Dateien hochladen");
  if (can.edit) parts.push("bearbeiten");
  const text =
    parts.length === 1 && can.read
      ? kind === "vaults"
        ? "kann nur ansehen"
        : "kann nur lesen"
      : parts.length
        ? `kann ${listed(parts)}`
        : "";
  return withManaging(text, can.assignRights);
}

/** One line under each right in „Rechte im Detail“. */
export const SUBMIT_RIGHT_HINTS: Record<string, string> = {
  read: "sieht die Anfrage",
  write: "schreibt Nachrichten, lädt Dateien hoch und ändert Angaben",
  assignRights: "lädt andere ein und legt fest, was sie dürfen",
};

export const CONTENT_RIGHT_HINTS: Record<string, string> = {
  read: "sieht alles hier",
  messages: "schreibt Nachrichten",
  documents: "lädt Dateien hoch",
  edit: "ändert Name und Beschreibung",
  assignRights: "legt fest, wer hier dabei ist und was er darf",
};
