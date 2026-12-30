import type { AssetInterface } from "@com.synergy/frontend-backend-dashboard/step";

/**
 * Does this key send the message? On a computer Enter sends and Shift+Enter
 * makes a new line. On a phone Enter is the only way to a new line, so there
 * only the button sends. While a word is still being put together (Japanese,
 * accents), Enter belongs to the keyboard.
 */
export const sendsOnKey = (key: {
  key: string;
  shiftKey: boolean;
  isComposing: boolean;
  hasTouchKeyboard: boolean;
}): boolean =>
  key.key === "Enter" &&
  !key.shiftKey &&
  !key.isComposing &&
  !key.hasTouchKeyboard;

/** A message sent, but not confirmed: which id it went out with. */
export interface MessageAttempt {
  id: string;
  content: string;
}

/** A message that is not sent yet, kept in the browser tab. */
export interface MessageDraft {
  text: string;
  files: AssetInterface[];
  attempt?: MessageAttempt | null;
}

const PREFIX = "synergie.dashboard.messageDraft.v1";

/** Per person too: on a shared computer nobody sees the draft of another. */
export const draftKey = (userId: string, placeId: string): string =>
  `${PREFIX}.${userId}.${placeId}`;

/** What to store; null if there is nothing worth keeping. */
export const storedDraft = (draft: MessageDraft): string | null =>
  draft.text.trim() || draft.files.length ? JSON.stringify(draft) : null;

/** Reads a stored draft; null if there is none or it is broken. */
export function parseDraft(stored: string | null): MessageDraft | null {
  if (!stored) return null;
  try {
    const value = JSON.parse(stored) as Partial<MessageDraft> | null;
    if (typeof value?.text !== "string") return null;
    const { attempt } = value;
    return {
      text: value.text,
      files: (Array.isArray(value.files) ? value.files : []).filter(
        (file) => typeof file?.filePath === "string"
      ),
      attempt:
        typeof attempt?.id === "string" && typeof attempt.content === "string"
          ? { id: attempt.id, content: attempt.content }
          : null,
    };
  } catch {
    return null;
  }
}

/**
 * The id a message is sent with. Sending the same again after an error keeps
 * its id, so the server stores it once; anything changed is a new message.
 */
export function attemptFor(
  previous: MessageAttempt | null | undefined,
  draft: Pick<MessageDraft, "text" | "files">,
  createId: () => string
): MessageAttempt {
  const content = JSON.stringify([
    draft.text,
    ...draft.files.map((file) => file.filePath),
  ]);
  return previous?.content === content
    ? previous
    : { id: createId(), content };
}

/** 32 random hex digits. Not `randomUUID`: that needs https. */
export const createMessageId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
