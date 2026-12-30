"use client";
import { useEffect, useId, useRef, useState } from "react";
import { MessageInterface } from "@com.synergy/frontend-backend-dashboard/message";
import {
  useAddMessageMutation,
  useGetMessagesQuery,
} from "@com.synergy/frontend-backend-dashboard/messageApi";
import { Types } from "mongoose";
import { useUser } from "@clerk/nextjs";
import {
  Download,
  FileText,
  Loader2,
  MessageSquare,
  Paperclip,
  Send,
  X,
} from "lucide-react";
import FileUpload from "../shared/file-upload/FileUpload";
import { AssetInterface } from "@com.synergy/frontend-backend-dashboard/step";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useGetStepQuery } from "@com.synergy/frontend-backend-dashboard/stepApi";
import { useGetChatQuery } from "@com.synergy/frontend-backend-dashboard/chatApi";
import { useGetSubmitQuery } from "@com.synergy/frontend-backend-dashboard/submitApi";
import type { ContentAccessShape } from "@com.synergy/frontend-backend-dashboard/access";
import { EmptyState } from "../shared/page/EmptyState";
import { buttonClasses, focusRing, inputClasses } from "../shared/page/classes";
import { groupByDay, messageTime } from "./messageDays";

/* eslint-disable-next-line */
export interface MessageSubmitProps {
  params: { id: string; stepId?: string; chatId?: string };
  style?: {
    addMessageFormClassName?: string;
    messageEndClassName?: string;
  };
  STORAGE_ZONE_REGION: string | undefined;
  STORAGE_ZONE_BASE_HOSTNAME: string | undefined;
  STORAGE_ZONE_NAME: string | undefined;
}

const fileUrl = (storageZone: string | undefined, filePath: string) =>
  `https://${storageZone}.b-cdn.net${filePath}`;

function download(url: string, asset: AssetInterface) {
  fetch(url, { method: "GET", headers: { "Content-Type": asset.type } })
    .then((response) => response.blob())
    .then((blob) => {
      const link = document.createElement("a");
      link.href = window.URL.createObjectURL(blob);
      link.setAttribute("download", asset.name);
      document.body.appendChild(link);
      link.click();
      link.parentNode?.removeChild(link);
    });
}

/** A file that came with a message: picture or name, and „Herunterladen“. */
const MessageFile = ({
  asset,
  storageZone,
}: {
  asset: AssetInterface;
  storageZone: string | undefined;
}) => {
  const url = fileUrl(storageZone, asset.filePath);
  const isImage =
    !!asset.type?.startsWith("image/") && asset.status === "uploaded";
  return (
    <li className="overflow-hidden rounded-xl border border-gray-200 bg-white">
      {isImage && (
        <img src={url} alt="" className="max-h-48 w-full object-cover" />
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
        <button
          type="button"
          onClick={() => download(url, asset)}
          className={`inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-cyan-700 hover:bg-cyan-50 hover:text-cyan-900 ${focusRing}`}
          title="Herunterladen"
        >
          <Download className="h-5 w-5" aria-hidden="true" />
          <span className="sr-only">{asset.name} herunterladen</span>
        </button>
      </div>
    </li>
  );
};

/**
 * One conversation: the messages and, below them, the field to write one.
 * Renders two siblings — the scrolling list and the form — so the page
 * around it decides the height (a flex column).
 */
export const MessageSubmit = (props: MessageSubmitProps) => {
  const {
    style,
    params,
    STORAGE_ZONE_REGION,
    STORAGE_ZONE_BASE_HOSTNAME,
    STORAGE_ZONE_NAME,
  } = props;
  const { id: submitId, stepId, chatId } = params;
  const [addMessage, { isLoading, error: addMessageError }] =
    useAddMessageMutation();
  const {
    data: messages,
    isLoading: isGetMessagesLoading,
    error: isGetMessagesError,
  } = useGetMessagesQuery(
    { submitId, stepId, chatId },
    {
      refetchOnFocus: true,
      refetchOnReconnect: true,
      refetchOnMountOrArgChange: true,
    }
  );

  const user = useUser();

  // Writing needs "Schreiben", attaching files also "Dokumente" — the
  // server checks the same. While the rights load, the form stays.
  const access = useAccess();
  // Same order as the API: a chat id wins over a step id.
  const { data: step } = useGetStepQuery(
    { submitId, stepId: stepId ?? "" },
    { skip: !stepId || !!chatId }
  );
  const { data: chat } = useGetChatQuery(
    { submitId, chatId: chatId ?? "" },
    { skip: !chatId }
  );
  const { data: submit } = useGetSubmitQuery(submitId);
  const place = chatId ? chat?.data?.chat : step?.data?.step;
  const capabilities = access.contentCapabilities(
    place as ContentAccessShape | undefined,
    "messages",
    submit?.data
  );
  const isRightsLoading = access.isLoading || !place;
  const mayWrite = isRightsLoading || capabilities.messages;
  const mayUpload = isRightsLoading || capabilities.documents;

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollContainerRef.current && messages) {
      scrollContainerRef.current.scrollTop =
        scrollContainerRef.current.scrollHeight;
    }
  }, [messages]);

  // Only set chatId on chat pages: `new Types.ObjectId(undefined)` is a
  // random id, which sent step messages to a chat that does not exist.
  const [newMessage, setNewMessage] = useState<Partial<MessageInterface>>({
    submitId: new Types.ObjectId(submitId),
    ...(chatId && { chatId: new Types.ObjectId(chatId) }),
    ...(stepId && { stepId: new Types.ObjectId(stepId) }),
    message: "",
    assets: [],
  });
  const [isAttaching, setIsAttaching] = useState(false);
  const inputId = useId();
  const uploadId = useId();

  const createNewMessage = async () => {
    const result = await addMessage({
      submitId: newMessage.submitId || new Types.ObjectId(submitId),
      ...(stepId && {
        stepId: newMessage.stepId || new Types.ObjectId(stepId),
      }),
      ...(chatId && {
        chatId: newMessage.chatId || new Types.ObjectId(chatId),
      }),
      message: newMessage.message,
      assets: attachments.filter((asset) => asset.status === "uploaded"),
    });
    // Not sent: text and files stay for the next try.
    if ("error" in result) return;
    setNewMessage((prev) => ({ ...prev, message: "", assets: [] }));
    setIsAttaching(false);
  };

  const attachments = newMessage.assets ?? [];
  // A file sent before it has arrived would stay "uploading" for good.
  const isUploading = attachments.some((a) => a.status === "uploading");
  const canSend = !isLoading && !isUploading && !!newMessage.message;
  const list = messages?.data?.messages ?? [];
  const isOwn = (message: (typeof list)[number]) =>
    !!user.user?.emailAddresses.some(
      (e) => e.emailAddress === message.sentByUserId?.emailAddress
    );

  return (
    <>
      <div
        className="flex min-h-0 w-full flex-1 flex-col self-start overflow-y-auto bg-gray-50 px-3 py-3 sm:px-4"
        ref={scrollContainerRef}
      >
        {isGetMessagesLoading ? (
          <div role="status" className="flex animate-pulse flex-col gap-3">
            <span className="sr-only">Nachrichten werden geladen…</span>
            {["w-3/5", "w-1/2 self-end", "w-2/3", "w-2/5 self-end"].map(
              (shape) => (
                <div
                  key={shape}
                  className={`h-16 rounded-2xl bg-gray-200 ${shape}`}
                />
              )
            )}
          </div>
        ) : isGetMessagesError ? (
          <div role="alert">
            <EmptyState title="Die Nachrichten konnten nicht geladen werden.">
              Bitte laden Sie die Seite neu oder versuchen Sie es später noch
              einmal.
            </EmptyState>
          </div>
        ) : list.length === 0 ? (
          <EmptyState icon={MessageSquare} title="Noch keine Nachrichten">
            {mayWrite
              ? "Schreiben Sie unten die erste Nachricht. Alle, die hier dabei sind, können sie lesen."
              : "Sobald hier jemand schreibt, sehen Sie es an dieser Stelle."}
          </EmptyState>
        ) : (
          <div role="log" aria-label="Nachrichten" className="flex flex-col">
            {groupByDay(list, new Date()).map((day) => (
              <section key={day.key} aria-label={day.label}>
                <h3 className="my-3 flex justify-center">
                  <span className="rounded-full border border-gray-200 bg-white px-3 py-1 text-xs font-medium text-gray-700">
                    {day.label}
                  </span>
                </h3>
                <ul className="flex flex-col gap-2">
                  {day.messages.map((message) => {
                    const own = isOwn(message);
                    const name =
                      [
                        message.sentByUserId?.firstName,
                        message.sentByUserId?.lastName,
                      ]
                        .filter(Boolean)
                        .join(" ") || "Unbekannte Person";
                    return (
                      <li
                        key={message._id}
                        className={`flex max-w-[88%] flex-col gap-1 sm:max-w-[75%] ${
                          own
                            ? `items-end self-end ${style?.messageEndClassName ?? ""}`
                            : "items-start self-start"
                        }`}
                      >
                        <div
                          className={`max-w-full rounded-2xl px-3.5 py-2 ${
                            own
                              ? "rounded-br-md border border-cyan-100 bg-cyan-50"
                              : "rounded-bl-md border border-gray-200 bg-white"
                          }`}
                        >
                          <p
                            className={
                              own
                                ? "sr-only"
                                : "mb-0.5 text-xs font-semibold text-cyan-800"
                            }
                          >
                            {own ? "Sie" : name}
                          </p>
                          <p className="whitespace-pre-wrap text-base text-gray-900 [overflow-wrap:anywhere] sm:text-sm">
                            {message.message}
                          </p>
                          <p className="mt-0.5 text-right text-xs text-gray-600">
                            <time
                              dateTime={new Date(
                                message.createdAt
                              ).toISOString()}
                            >
                              {messageTime(message.createdAt)}
                            </time>
                          </p>
                        </div>
                        {!!message.assets?.length && (
                          <ul className="flex w-64 max-w-full flex-col gap-1">
                            {message.assets.map((asset, index) => (
                              <MessageFile
                                key={index}
                                asset={asset}
                                storageZone={STORAGE_ZONE_NAME}
                              />
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>

      {!mayWrite && (
        <p
          className={`w-full shrink-0 border-t border-gray-200 bg-white p-4 text-center text-sm text-gray-600 ${style?.addMessageFormClassName ?? ""}`}
        >
          Sie können hier mitlesen. Schreiben kann nur, wer dafür freigeschaltet
          ist.
        </p>
      )}
      <form
        className={`w-full shrink-0 border-t border-gray-200 bg-white px-3 py-3 sm:px-4 ${style?.addMessageFormClassName ?? ""} ${mayWrite ? "" : "hidden"}`}
        onSubmit={(e) => {
          e.preventDefault();
          if (canSend) createNewMessage();
        }}
      >
        {addMessageError && (
          <p role="alert" className="mb-2 text-sm text-red-700">
            Die Nachricht konnte nicht gesendet werden. Bitte versuchen Sie es
            noch einmal.
          </p>
        )}

        {isAttaching && mayUpload ? (
          <div id={uploadId} className="mb-3 max-h-72 overflow-y-auto">
            <FileUpload
              submitId={submitId}
              stepId={stepId}
              setAssets={(asset) => {
                if (typeof asset === "function") {
                  setNewMessage((prev) => ({
                    ...prev,
                    assets:
                      asset instanceof Function
                        ? asset({
                            // @ts-ignore
                            assets: prev.assets as AssetInterface[],
                          }).assets
                        : [...(prev.assets || []), asset],
                  }));
                } else {
                  setNewMessage((prev) => ({
                    ...prev,
                    assets: [...(prev.assets || []), asset],
                  }));
                }
              }}
              assets={newMessage.assets}
              STORAGE_ZONE_REGION={STORAGE_ZONE_REGION}
              STORAGE_ZONE_BASE_HOSTNAME={STORAGE_ZONE_BASE_HOSTNAME}
              STORAGE_ZONE_NAME={STORAGE_ZONE_NAME}
            />
          </div>
        ) : (
          attachments.length > 0 && (
            <ul className="mb-2 flex max-h-28 flex-col gap-1 overflow-y-auto">
              {attachments.map((asset, index) => (
                <li
                  key={index}
                  className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 pl-3"
                >
                  <Paperclip
                    className="h-4 w-4 shrink-0 text-gray-500"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate text-sm text-gray-900">
                    {asset.name}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setNewMessage((prev) => ({
                        ...prev,
                        assets: prev.assets?.filter(
                          (other) => other.filePath !== asset.filePath
                        ),
                      }))
                    }
                    className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 hover:text-gray-900 ${focusRing}`}
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                    <span className="sr-only">{asset.name} entfernen</span>
                  </button>
                </li>
              ))}
            </ul>
          )
        )}

        <div className="flex items-stretch gap-2">
          {mayUpload && (
            <button
              type="button"
              aria-expanded={isAttaching}
              aria-controls={isAttaching ? uploadId : undefined}
              onClick={() => setIsAttaching(!isAttaching)}
              className={buttonClasses(
                "secondary",
                "shrink-0 max-sm:min-w-[60px] max-sm:flex-col max-sm:!gap-0.5 max-sm:!px-1 max-sm:!py-1 max-sm:!text-[11px]"
              )}
            >
              {isAttaching ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Paperclip className="h-5 w-5" aria-hidden="true" />
              )}
              {isAttaching ? "Fertig" : "Anhang"}
            </button>
          )}
          <label htmlFor={inputId} className="sr-only">
            Ihre Nachricht
          </label>
          <input
            type="text"
            id={inputId}
            className={`${inputClasses} !w-auto min-w-0 flex-1`}
            placeholder="Nachricht schreiben…"
            autoComplete="off"
            value={newMessage.message}
            readOnly={isLoading}
            onChange={(e) =>
              setNewMessage({ ...newMessage, message: e.target.value })
            }
          />
          <button
            type="submit"
            className={buttonClasses(
              "primary",
              "shrink-0 max-sm:min-w-[60px] max-sm:flex-col max-sm:!gap-0.5 max-sm:!px-1 max-sm:!py-1 max-sm:!text-[11px]"
            )}
            disabled={!canSend}
          >
            {isLoading ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-5 w-5" aria-hidden="true" />
            )}
            Senden
          </button>
        </div>
        {isUploading && (
          <p role="status" className="mt-2 text-xs text-gray-600">
            Ein Anhang wird noch hochgeladen. Danach können Sie senden.
          </p>
        )}
      </form>
    </>
  );
};

export default MessageSubmit;
