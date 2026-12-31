"use client";
import { DELETED_ACCOUNT } from "@com.synergy/frontend-backend-dashboard/portal/accountRules";
import { useState } from "react";
import { Download, FileText, Loader2, Trash2 } from "lucide-react";
import type { MessagePopulatedUser } from "@com.synergy/frontend-backend-dashboard/message";
import { useDeleteMessageMutation } from "@com.synergy/frontend-backend-dashboard/messageApi";
import { DELETED_MESSAGE_TEXT } from "@com.synergy/frontend-backend-dashboard/messages/message";
import type { AssetInterface } from "@com.synergy/frontend-backend-dashboard/step";
import {
  submitFileUrl,
  type SubmitFileRef,
} from "@com.synergy/frontend-backend-dashboard/storage/submitFiles";
import FileImage from "../shared/files/FileImage";
import { buttonClasses, focusRing } from "../shared/page/classes";
import { messageTime } from "./messageDays";
import { useT } from "../shared/language/useT";

/** Where the files of the messages hang. */
export type FilePlace = Omit<SubmitFileRef, "filePath">;

/** A file that came with a message: picture or name, and „Herunterladen“. */
const MessageFile = ({
  asset,
  place,
}: {
  asset: AssetInterface;
  place: FilePlace;
}) => {
  const t = useT();
  const file = { ...place, filePath: asset.filePath };
  const isImage =
    !!asset.type?.startsWith("image/") && asset.status === "uploaded";
  return (
    <li className="overflow-hidden rounded-xl border border-gray-200 bg-white">
      {isImage && (
        <a
          href={submitFileUrl(file)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t(`${asset.name} ansehen (neuer Tab)`)}
          className={`block ${focusRing}`}
        >
          <FileImage file={file} className="max-h-48 w-full object-cover" />
        </a>
      )}
      <div className="flex items-center gap-2 py-1 pl-3 pr-1">
        {!isImage && (
          <FileText
            className="h-6 w-6 shrink-0 text-gray-500"
            aria-hidden="true"
          />
        )}
        <span className="min-w-0 flex-1 break-words text-sm text-gray-900 [overflow-wrap:anywhere]">
          {asset.name}
        </span>
        <a
          href={submitFileUrl(file, { download: true })}
          className={`inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-cyan-700 hover:bg-cyan-50 hover:text-cyan-900 ${focusRing}`}
          title={t("Herunterladen")}
        >
          <Download className="h-5 w-5" aria-hidden="true" />
          <span className="sr-only">{t(`${asset.name} herunterladen`)}</span>
        </a>
      </div>
    </li>
  );
};

/** Asks before a message is taken back. */
const DeleteQuestion = ({
  submitId,
  messageId,
  onClose,
}: {
  submitId: string;
  messageId: string;
  onClose: () => void;
}) => {
  const t = useT();
  const [deleteMessage, { isLoading, error }] = useDeleteMessageMutation();
  return (
    <div
      role="group"
      aria-label={t("Nachricht löschen")}
      className="w-full rounded-xl border border-gray-200 bg-white p-3 text-sm text-gray-700"
    >
      <p>
        <strong className="font-semibold text-gray-900">
          {t("Nachricht löschen?")}
        </strong>{" "}
        {t(
          "Text und Anhänge sind dann hier weg. Die E-Mail an die anderen ist schon verschickt."
        )}
      </p>
      {error && (
        <p role="alert" className="mt-2 text-red-700">
          {t("Das hat nicht geklappt. Bitte versuchen Sie es noch einmal.")}
        </p>
      )}
      <div className="mt-2 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className={buttonClasses("quiet")}
        >
          {t("Abbrechen")}
        </button>
        <button
          type="button"
          disabled={isLoading}
          onClick={async () => {
            const result = await deleteMessage({ submitId, messageId });
            if (!("error" in result)) onClose();
          }}
          className={buttonClasses("danger")}
        >
          {isLoading && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {t("Löschen")}
        </button>
      </div>
    </div>
  );
};

/** One message of a conversation; the own ones are at the right. */
export const MessageBubble = ({
  message,
  isOwn,
  mayDelete,
  place,
  className = "",
}: {
  message: MessagePopulatedUser;
  isOwn: boolean;
  mayDelete: boolean;
  place: FilePlace;
  className?: string;
}) => {
  const t = useT();
  const [isAsking, setIsAsking] = useState(false);
  const { sentByUserId: sender, deletedAt } = message;
  const name =
    [sender?.firstName, sender?.lastName].filter(Boolean).join(" ") ||
    t(DELETED_ACCOUNT);
  const text = deletedAt ? t(DELETED_MESSAGE_TEXT) : message.message;
  return (
    <li
      className={`flex max-w-[88%] flex-col gap-1 sm:max-w-[75%] ${
        isOwn ? `items-end self-end ${className}` : "items-start self-start"
      }`}
    >
      <div
        className={`flex max-w-full items-center gap-1 ${
          isOwn ? "flex-row-reverse" : ""
        }`}
      >
        <div
          className={`min-w-0 rounded-2xl px-3.5 py-2 ${
            isOwn
              ? "rounded-br-md border border-cyan-100 bg-cyan-50"
              : "rounded-bl-md border border-gray-200 bg-white"
          }`}
        >
          <p
            className={
              isOwn ? "sr-only" : "mb-0.5 text-xs font-semibold text-cyan-800"
            }
          >
            {t(isOwn ? "Sie" : name)}
          </p>
          {text && (
            <p
              className={`whitespace-pre-wrap text-base [overflow-wrap:anywhere] sm:text-sm ${
                deletedAt ? "italic text-gray-600" : "text-gray-900"
              }`}
            >
              {text}
            </p>
          )}
          <p className="mt-0.5 text-right text-xs text-gray-600">
            <time dateTime={new Date(message.createdAt).toISOString()}>
              {messageTime(message.createdAt)}
            </time>
          </p>
        </div>
        {mayDelete && !isAsking && (
          <button
            type="button"
            onClick={() => setIsAsking(true)}
            title={t("Nachricht löschen")}
            className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700 ${focusRing}`}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">
              {t(`Nachricht von ${messageTime(message.createdAt)} löschen`)}
            </span>
          </button>
        )}
      </div>
      {!!message.assets?.length && (
        <ul className="flex w-64 max-w-full flex-col gap-1">
          {message.assets.map((asset, index) => (
            <MessageFile key={index} asset={asset} place={place} />
          ))}
        </ul>
      )}
      {mayDelete && isAsking && (
        <DeleteQuestion
          submitId={place.submitId}
          messageId={String(message._id)}
          onClose={() => setIsAsking(false)}
        />
      )}
    </li>
  );
};

export default MessageBubble;
