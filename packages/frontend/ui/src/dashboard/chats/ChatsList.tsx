"use client";
import { ChatInterface } from "@com.synergy/frontend-backend-dashboard/chat";
import {
  useAddChatMutation,
  useGetChatsQuery,
} from "@com.synergy/frontend-backend-dashboard/chatApi";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ChevronRight, Loader2, MessageSquare, Plus } from "lucide-react";
import { Types } from "mongoose";
import { useEffect, useId, useState } from "react";
import { EmptyState } from "../shared/page/EmptyState";
import { buttonClasses, inputClasses } from "../shared/page/classes";

/* eslint-disable-next-line */
export interface StepsListProps {
  params: { id: string };
  className?: string;
  /** The conversation that is open beside the list. */
  activeId?: string;
}

/** The conversations of an Anfrage; „Neue Unterhaltung“ opens the form. */
export const ChatsList = (props: StepsListProps) => {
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

  const [addChat, { isLoading: isAddChatLoading, error: addChatError }] =
    useAddChatMutation();

  const [isCreating, setIsCreating] = useState(false);
  const inputId = useId();
  const [newChat, setNewChat] = useState<Partial<ChatInterface>>({
    order: chats?.data?.chats.length ? chats.data.chats.length + 1 : 1,
    title: "",
    description: "",
    submitId: new Types.ObjectId(submitId),
  });

  useEffect(() => {
    if (chats?.data?.chats.length) {
      setNewChat((prev) => ({
        ...prev,
        order: chats.data.chats.length + 1,
      }));
    }
  }, [chats?.data?.chats.length]);

  const createNewChat = async () => {
    if (isAddChatLoading || !newChat.title?.trim()) return;
    try {
      await addChat({
        submitId: newChat.submitId || new Types.ObjectId(submitId),
        ...newChat,
      }).unwrap();
      setNewChat((prev) => ({ ...prev, title: "" }));
      setIsCreating(false);
    } catch {
      // The form stays open with the title; addChatError shows why.
    }
  };

  const list = chats?.data?.chats ?? [];

  return (
    <div className={`flex min-h-0 flex-1 flex-col ${className}`}>
      <div className="flex shrink-0 items-center justify-between gap-2 px-4 py-2">
        <h2 className="text-base font-semibold text-gray-900">
          Unterhaltungen
        </h2>
        {!isCreating && !error && (
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className={buttonClasses("secondary", "!px-3")}
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
            Neue Unterhaltung
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {isCreating && (
          <form
            className="mx-4 mb-3 rounded-xl border border-gray-200 bg-gray-50 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              createNewChat();
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setIsCreating(false);
            }}
          >
            <label
              htmlFor={inputId}
              className="mb-1 block text-sm font-medium text-gray-900"
            >
              Worum geht es?
            </label>
            <input
              id={inputId}
              type="text"
              autoFocus
              className={inputClasses}
              placeholder="z. B. Fragen zum Termin"
              value={newChat.title}
              onChange={(e) =>
                setNewChat({ ...newChat, title: e.target.value })
              }
            />
            <p className="mt-2 text-sm text-gray-600">
              Zuerst sehen nur Sie und das Büro die Unterhaltung. Andere holen
              Sie danach unter „Einstellungen“ dazu.
            </p>
            {addChatError && (
              <p role="alert" className="mt-2 text-sm text-red-700">
                Die Unterhaltung konnte nicht angelegt werden. Bitte versuchen
                Sie es noch einmal.
              </p>
            )}
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsCreating(false)}
                className={buttonClasses("quiet")}
              >
                Abbrechen
              </button>
              <button
                type="submit"
                disabled={isAddChatLoading || !newChat.title?.trim()}
                className={buttonClasses("primary")}
              >
                {isAddChatLoading && (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                )}
                Anlegen
              </button>
            </div>
          </form>
        )}

        {error ? (
          <div role="alert">
            <EmptyState title="Die Unterhaltungen konnten nicht geladen werden.">
              Bitte laden Sie die Seite neu oder versuchen Sie es später noch
              einmal.
            </EmptyState>
          </div>
        ) : isGetChatsLoading ? (
          <div role="status" className="animate-pulse space-y-2 px-4">
            <span className="sr-only">Unterhaltungen werden geladen…</span>
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="h-14 rounded-xl bg-gray-100" />
            ))}
          </div>
        ) : list.length === 0 ? (
          !isCreating && (
            <EmptyState icon={MessageSquare} title="Noch keine Unterhaltungen">
              Hier schreiben Sie miteinander über diese Anfrage, zum Beispiel
              zum Termin oder zur Anlage.
            </EmptyState>
          )
        ) : (
          <ul className="divide-y divide-gray-100 border-y border-gray-100">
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
