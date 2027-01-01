"use client";
import {
  useAddChatMutation,
  useGetChatsQuery,
} from "@com.synergy/frontend-backend-dashboard/chatApi";
import {
  Link,
  useRouter,
} from "@com.synergy/frontend-shared-internationalization/routing";
import { ChevronRight, MessageSquare, Plus } from "lucide-react";
import { Types } from "mongoose";
import { useState } from "react";
import { UnreadBadge } from "../messages/UnreadBadge";
import { useUnread } from "../messages/useUnread";
import { EmptyState } from "../shared/page/EmptyState";
import { buttonClasses } from "../shared/page/classes";
import { useSubmitPage } from "../submits/detail/useSubmitPage";
import { CreateContentForm } from "../submits/members/CreateContentForm";
import { useT } from "../shared/language/useT";

/* eslint-disable-next-line */
export interface StepsListProps {
  params: { id: string };
  className?: string;
  /** The conversation that is open beside the list. */
  activeId?: string;
}

/**
 * The conversations of an Anfrage; „Neue Unterhaltung“ opens the form, and
 * then the new one.
 */
export const ChatsList = (props: StepsListProps) => {
  const t = useT();
  const {
    params: { id: submitId },
    className = "",
    activeId,
  } = props;

  const {
    data: chats,
    isLoading: isGetChatsLoading,
    error,
  } = useGetChatsQuery(
    { submitId },
    {
      refetchOnFocus: true,
      refetchOnReconnect: true,
      refetchOnMountOrArgChange: true,
    }
  );

  const [addChat] = useAddChatMutation();
  const [isCreating, setIsCreating] = useState(false);
  const unread = useUnread();
  const { mayStart } = useSubmitPage(submitId);
  const router = useRouter();

  const list = chats?.data?.chats ?? [];

  return (
    <div className={`flex min-h-0 flex-1 flex-col ${className}`}>
      <div className="flex min-h-[60px] shrink-0 flex-wrap items-center justify-between gap-2 px-4 py-2">
        <h2 className="text-base font-semibold text-gray-900">
          {t("Unterhaltungen")}
        </h2>
        {!isCreating && !error && mayStart("chats") && (
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className={buttonClasses("secondary", "whitespace-nowrap !px-3")}
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
            {t("Neue Unterhaltung")}
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {isCreating && (
          <CreateContentForm
            submitId={submitId}
            label={t("Worum geht es?")}
            placeholder={t("z. B. Fragen zum Termin")}
            create={async (content) => {
              const created: any = await addChat({
                submitId: new Types.ObjectId(submitId),
                order: list.length + 1,
                description: "",
                ...content,
              }).unwrap();
              router.push(
                `/dashboard/submits/${submitId}/chats/${created.data._id}/messages`
              );
            }}
            onClose={() => setIsCreating(false)}
            failedText={t("Die Unterhaltung konnte nicht angelegt werden.")}
            className="mx-4 mb-3 bg-gray-50 p-3"
          />
        )}

        {error ? (
          <div role="alert">
            <EmptyState
              title={t("Die Unterhaltungen konnten nicht geladen werden.")}
            >
              {t(
                "Bitte laden Sie die Seite neu oder versuchen Sie es später noch einmal."
              )}
            </EmptyState>
          </div>
        ) : isGetChatsLoading ? (
          <div role="status" className="animate-pulse space-y-2 px-4">
            <span className="sr-only">
              {t("Unterhaltungen werden geladen…")}
            </span>
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="h-14 rounded-xl bg-gray-100" />
            ))}
          </div>
        ) : list.length === 0 ? (
          !isCreating && (
            <EmptyState
              icon={MessageSquare}
              title={t("Noch keine Unterhaltungen")}
            >
              {t(
                "Hier schreiben Sie miteinander über diese Anfrage, zum Beispiel zum Termin oder zur Anlage."
              )}
            </EmptyState>
          )
        ) : (
          <ul
            data-tour="chat-list"
            className="divide-y divide-gray-100 border-y border-gray-100"
          >
            {list.map((chat: any) => {
              const isActive = String(chat._id) === activeId;
              return (
                <li key={chat._id}>
                  <Link
                    href={`/dashboard/submits/${submitId}/chats/${chat._id}/messages`}
                    aria-current={isActive ? "page" : undefined}
                    className={`flex min-h-[64px] items-center gap-3 border-l-4 py-2 pl-3 pr-4 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-700 ${
                      isActive
                        ? "border-l-synergy-light-blue bg-cyan-50"
                        : "border-l-transparent hover:bg-gray-50"
                    }`}
                  >
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                        isActive
                          ? "bg-white text-cyan-800"
                          : "bg-gray-100 text-gray-600"
                      }`}
                    >
                      <MessageSquare className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 font-medium text-gray-900 [overflow-wrap:anywhere]">
                        {chat.title}
                      </span>
                      {chat.description && (
                        <span className="block truncate text-sm text-gray-600">
                          {chat.description}
                        </span>
                      )}
                    </span>
                    <UnreadBadge
                      count={unread.ofPlace(submitId, String(chat._id))}
                    />
                    <ChevronRight
                      className="h-5 w-5 shrink-0 text-gray-400"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};

export default ChatsList;
