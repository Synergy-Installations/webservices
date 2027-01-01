"use client";
import { useEffect, useId, useRef, useState } from "react";
import {
  useAddMessageMutation,
  useGetMessagesQuery,
  useMarkMessagesReadMutation,
} from "@com.synergy/frontend-backend-dashboard/messageApi";
import { canDeleteMessage } from "@com.synergy/frontend-backend-dashboard/messages/message";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Loader2, MessageSquare, Paperclip, Send, X } from "lucide-react";
import FileUpload from "../shared/file-upload/FileUpload";
import {
  releasePreviews,
  storedFileOf,
  type UploadFile,
} from "../shared/file-upload/uploads";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useGetStepQuery } from "@com.synergy/frontend-backend-dashboard/stepApi";
import { useGetChatQuery } from "@com.synergy/frontend-backend-dashboard/chatApi";
import { useGetSubmitQuery } from "@com.synergy/frontend-backend-dashboard/submitApi";
import type { ContentAccessShape } from "@com.synergy/frontend-backend-dashboard/access";
import { EmptyState } from "../shared/page/EmptyState";
import { buttonClasses, focusRing } from "../shared/page/classes";
import { MessageBubble } from "./MessageBubble";
import { groupByDay } from "./messageDays";
import { attemptFor, createMessageId } from "./messageField";
import { MessageTextField } from "./MessageTextField";
import { useMessageDraft } from "./useMessageDraft";
import { MESSAGES_POLL_MS, usePageVisible } from "./usePageVisible";
import { useUnread } from "./useUnread";
import { useT } from "../shared/language/useT";

/* eslint-disable-next-line */
export interface MessageSubmitProps {
  params: { id: string; stepId?: string; chatId?: string };
  style?: {
    addMessageFormClassName?: string;
    messageEndClassName?: string;
  };
}

/** Closer to the end than this, new messages move the list. */
const NEAR_END_PX = 80;

/**
 * One conversation: the messages and, below them, the field to write one.
 * Renders two siblings — the scrolling list and the form — so the page
 * around it decides the height (a flex column). Give it a `key` per
 * conversation.
 */
export const MessageSubmit = (props: MessageSubmitProps) => {
  const t = useT();
  const { style, params } = props;
  const { id: submitId, stepId, chatId } = params;
  // Same order as the API: a chat id wins over a step id.
  const messagePlace = chatId ? { chatId } : { stepId };
  const placeId = chatId ?? stepId ?? "";
  const [addMessage, { isLoading, error: addMessageError }] =
    useAddMessageMutation();
  const isPageVisible = usePageVisible(() => refetch());
  const {
    data: messages,
    isLoading: isGetMessagesLoading,
    error: getMessagesError,
    refetch,
  } = useGetMessagesQuery(
    { submitId, ...messagePlace },
    {
      refetchOnMountOrArgChange: true,
      pollingInterval: isPageVisible ? MESSAGES_POLL_MS : 0,
    }
  );
  const list = messages?.data?.messages ?? [];
  const last = list[list.length - 1];

  // Writing needs "Schreiben", attaching files also "Dokumente" — the
  // server checks the same. While the rights load, the form stays.
  const access = useAccess();
  const { isOn } = useFeatures();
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
  const filePlace = {
    submitId,
    kind: chatId ? "chat" : "step-messages",
    itemId: placeId,
  } as const;
  const capabilities = access.contentCapabilities(
    place as ContentAccessShape | undefined,
    "messages",
    submit?.data
  );
  const isRightsLoading = access.isLoading || !place;
  const mayWrite = isRightsLoading || capabilities.messages;
  const mayUpload = isRightsLoading || capabilities.documents;
  const isOwn = (message: (typeof list)[number]) =>
    !!access.me && message.sentByUserId?._id === access.me.dbUserId;
  const mayDelete = (message: (typeof list)[number]) =>
    !!access.me &&
    isOn("messageDelete") &&
    canDeleteMessage(access.me, {
      sentByUserId: message.sentByUserId?._id,
      deletedAt: message.deletedAt,
    });

  // At the end of the list new messages come into view; who reads further up
  // stays there, unless they have just written something themselves.
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const isAtEnd = useRef(true);
  const scrollToEnd = () => {
    const element = scrollRef.current;
    if (element && isAtEnd.current) element.scrollTop = element.scrollHeight;
  };
  useEffect(scrollToEnd, [list.length]);
  useEffect(() => {
    const element = scrollRef.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    // The field below grew, or the keyboard of the phone opened.
    const observer = new ResizeObserver(scrollToEnd);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // What is on the screen counts as read.
  const [markRead] = useMarkMessagesReadMutation();
  const unread = useUnread().ofPlace(submitId, placeId);
  // The entry behind the bell goes along.
  const hasBell = isOn("notificationCenter");
  const upTo = last && new Date(last.createdAt).toISOString();
  useEffect(() => {
    if (!isPageVisible || !(unread || hasBell) || !upTo) return;
    markRead({ submitId, ...(chatId ? { chatId } : { stepId }), upTo });
  }, [
    isPageVisible,
    unread,
    hasBell,
    upTo,
    markRead,
    submitId,
    chatId,
    stepId,
  ]);

  const draft = useMessageDraft(placeId);
  const { text, files: attachments, setFiles: setAttachments } = draft;
  const removeAttachment = (file: UploadFile) => {
    releasePreviews([file]);
    setAttachments((prev) =>
      prev.filter((other) => other.filePath !== file.filePath)
    );
  };
  const [isAttaching, setIsAttaching] = useState(false);
  const inputId = useId();
  const uploadId = useId();

  // A file sent before it has arrived would stay "uploading" for good.
  const isUploading = attachments.some((a) => a.status === "uploading");
  const files = attachments
    .filter((asset) => asset.status === "uploaded")
    .map(storedFileOf);
  // A photo says enough without words.
  const canSend =
    !isLoading && !isUploading && (!!text.trim() || files.length > 0);

  const send = async () => {
    if (!canSend) return;
    const attempt = attemptFor(draft.attempt, { text, files }, createMessageId);
    draft.setAttempt(attempt);
    const result = await addMessage({
      submitId,
      ...messagePlace,
      message: text,
      assets: files,
      clientId: attempt.id,
    });
    // Not sent: text and files stay for the next try.
    if ("error" in result) return;
    isAtEnd.current = true;
    draft.clear();
    setIsAttaching(false);
  };

  return (
    <>
      <div
        // The button of the assistant must not cover the last message.
        className="flex min-h-0 w-full flex-1 flex-col self-start overflow-y-auto bg-gray-50 px-3 pb-[calc(0.75rem+var(--assistant-button,0px))] pt-3 sm:px-4"
        ref={scrollRef}
        onScroll={({
          currentTarget: { scrollHeight, scrollTop, clientHeight },
        }) => {
          isAtEnd.current =
            scrollHeight - scrollTop - clientHeight < NEAR_END_PX;
        }}
      >
        {isGetMessagesLoading ? (
          <div role="status" className="flex animate-pulse flex-col gap-3">
            <span className="sr-only">{t("Nachrichten werden geladen…")}</span>
            {["w-3/5", "w-1/2 self-end", "w-2/3", "w-2/5 self-end"].map(
              (shape) => (
                <div
                  key={shape}
                  className={`h-16 rounded-2xl bg-gray-200 ${shape}`}
                />
              )
            )}
          </div>
        ) : getMessagesError && !messages ? (
          <div role="alert">
            <EmptyState
              title={t("Die Nachrichten konnten nicht geladen werden.")}
            >
              {t(
                "Bitte laden Sie die Seite neu oder versuchen Sie es später noch einmal."
              )}
            </EmptyState>
          </div>
        ) : list.length === 0 ? (
          <EmptyState icon={MessageSquare} title={t("Noch keine Nachrichten")}>
            {t(
              mayWrite
                ? "Schreiben Sie unten die erste Nachricht. Alle, die hier dabei sind, können sie lesen."
                : "Sobald hier jemand schreibt, sehen Sie es an dieser Stelle."
            )}
          </EmptyState>
        ) : (
          <div
            role="log"
            aria-label={t("Nachrichten")}
            className="flex flex-col"
          >
            {groupByDay(list, new Date()).map((day) => (
              <section key={day.key} aria-label={t(day.label)}>
                <h3 className="my-3 flex justify-center">
                  <span className="rounded-full border border-gray-200 bg-white px-3 py-1 text-xs font-medium text-gray-700">
                    {t(day.label)}
                  </span>
                </h3>
                <ul className="flex flex-col gap-2">
                  {day.messages.map((message) => (
                    <MessageBubble
                      key={message._id}
                      message={message}
                      isOwn={isOwn(message)}
                      mayDelete={mayDelete(message)}
                      place={filePlace}
                      className={style?.messageEndClassName}
                    />
                  ))}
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
          {t(
            "Sie können hier mitlesen. Schreiben kann nur, wer dafür freigeschaltet ist."
          )}
        </p>
      )}
      <form
        data-tour="message-field"
        className={`w-full shrink-0 border-t border-gray-200 bg-white px-3 py-3 sm:px-4 ${style?.addMessageFormClassName ?? ""} ${mayWrite ? "" : "hidden"}`}
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        {addMessageError && (
          <p role="alert" className="mb-2 text-sm text-red-700">
            {t(
              "Die Nachricht konnte nicht gesendet werden. Bitte versuchen Sie es noch einmal."
            )}
          </p>
        )}

        {isAttaching && mayUpload ? (
          <div id={uploadId} className="mb-3 max-h-72 overflow-y-auto">
            <FileUpload
              submitId={submitId}
              place={{ stepId, chatId }}
              files={attachments}
              setFiles={setAttachments}
              onRemove={removeAttachment}
            />
          </div>
        ) : (
          attachments.length > 0 && (
            <ul className="!mb-2 flex max-h-28 flex-col gap-1 overflow-y-auto">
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
                    onClick={() => removeAttachment(asset)}
                    className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 hover:text-gray-900 ${focusRing}`}
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                    <span className="sr-only">
                      {t(`${asset.name} entfernen`)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )
        )}

        <div className="flex items-end gap-2">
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
              {t(isAttaching ? "Fertig" : "Anhang")}
            </button>
          )}
          <label htmlFor={inputId} className="sr-only">
            {t("Ihre Nachricht")}
          </label>
          <MessageTextField
            id={inputId}
            className="!w-auto min-w-0 flex-1"
            placeholder={t("Nachricht schreiben…")}
            autoComplete="off"
            value={text}
            readOnly={isLoading}
            onChange={(e) => draft.setText(e.target.value)}
            onSend={send}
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
            {t("Senden")}
          </button>
        </div>
        {isUploading && (
          <p role="status" className="mt-2 text-xs text-gray-600">
            {t("Ein Anhang wird noch hochgeladen. Danach können Sie senden.")}
          </p>
        )}
      </form>
    </>
  );
};

export default MessageSubmit;
