/**
 * Rules for a single message — pure, no database, for the routes, the mails
 * and the dashboard.
 */
import type { AccessContext } from "../auth/access";

/** What stands in place of a message somebody took back. */
export const DELETED_MESSAGE_TEXT = "Nachricht gelöscht";

/**
 * Text of a message for mails. A message may be files only (a photo from the
 * roof); then the mail says what came.
 */
export function messageText(message: {
  message?: string | null;
  assets?: readonly { type?: string }[] | null;
}): string {
  if (message.message?.trim()) return message.message;
  const files = message.assets ?? [];
  if (!files.length) return "";
  const arePhotos = files.every((file) => file.type?.startsWith("image/"));
  if (files.length === 1) return arePhotos ? "Foto gesendet" : "Datei gesendet";
  return `${files.length} ${arePhotos ? "Fotos" : "Dateien"} gesendet`;
}

/** May take back this message: the own one, admins any. */
export function canDeleteMessage(
  ctx: Pick<AccessContext, "dbUserId" | "isAdmin">,
  message: { sentByUserId?: unknown; deletedAt?: unknown }
): boolean {
  if (message.deletedAt) return false;
  return (
    ctx.isAdmin ||
    (!!ctx.dbUserId && String(message.sentByUserId) === ctx.dbUserId)
  );
}

/**
 * The id a browser gives a message, so the server stores it once even if it
 * is sent again after a lost answer. Null if it is not one.
 */
export const pickClientId = (value: unknown): string | null =>
  typeof value === "string" && /^[\w-]{16,64}$/.test(value) ? value : null;
