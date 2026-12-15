"use client";

import { usePathname } from "next/navigation";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { IsUpdateChatLoadingState } from "@com.synergy/frontend-ui/ChatSubmitSettings";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useGetChatQuery } from "@com.synergy/frontend-backend-dashboard/chatApi";
import { useGetSubmitQuery } from "@com.synergy/frontend-backend-dashboard/submitApi";
import type { ContentAccessShape } from "@com.synergy/frontend-backend-dashboard/access";
import { ChevronLeft, Loader2, Settings } from "lucide-react";
import { buttonClasses, focusRing } from "../../shared/page/classes";

/* eslint-disable-next-line */
export interface SingleChatTabsProps {
  params: { id: string; chatId?: string };
  SingleChatTabsEdit?: SingleChatTabsEdit;
}

interface SingleChatTabsEdit {
  saveChatToggle: boolean;
  setSaveChatToggle: (saveChatToggle: boolean) => void;
  editChatToggle: boolean;
  setEditChatToggle: (editChatToggle: boolean) => void;
  isUpdateChatLoading: IsUpdateChatLoadingState;
  setIsUpdateChatLoading: React.Dispatch<
    React.SetStateAction<IsUpdateChatLoadingState>
  >;
}

const backClasses = `-ml-2 inline-flex min-h-[44px] items-center gap-0.5 rounded px-2 text-sm font-medium text-cyan-700 hover:text-cyan-900 hover:underline ${focusRing}`;

/**
 * Head of an open conversation: the way back, its name and — for those who
 * may change something — the settings.
 */
export const SingleChatTabs = (props: SingleChatTabsProps) => {
  const {
    params: { id, chatId },
    SingleChatTabsEdit: edit,
  } = props;

  const isSettings = !!usePathname()?.includes("settings");
  const access = useAccess();
  const { data } = useGetChatQuery(
    { submitId: id, chatId: chatId ?? "" },
    { skip: !chatId }
  );
  const { data: submit } = useGetSubmitQuery(id);
  const chat = data?.data?.chat as
    | (ContentAccessShape & { title?: string; description?: string })
    | undefined;
  // Only what is shown; the server checks every change itself.
  const mayChange =
    !!chat &&
    (access.canManageContentAccess(chat, "chats") ||
      access.contentCapabilities(chat, "chats", submit?.data).edit);

  const messagesHref = `/dashboard/submits/${id}/chats/${chatId}/messages`;

  return (
    <div className="shrink-0 border-b border-gray-200 bg-white px-4 py-1">
      {isSettings ? (
        <Link href={messagesHref} className={backClasses}>
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Zurück zur Unterhaltung
        </Link>
      ) : (
        <Link
          href={`/dashboard/submits/${id}/chats`}
          className={`${backClasses} md:!hidden`}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Alle Unterhaltungen
        </Link>
      )}
      <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-gray-900 [overflow-wrap:anywhere]">
            {chat?.title}
          </h2>
          {!isSettings && chat?.description && (
            <p className="line-clamp-2 text-sm text-gray-600">
              {chat.description}
            </p>
          )}
        </div>
        {!isSettings && mayChange && (
          <Link
            href={`/dashboard/submits/${id}/chats/${chatId}/settings`}
            className={buttonClasses("quiet", "shrink-0 max-sm:!px-2.5")}
          >
            <Settings className="h-5 w-5" aria-hidden="true" />
            <span className="max-sm:sr-only">Einstellungen</span>
          </Link>
        )}
        {isSettings && edit && mayChange && (
          <div className="flex shrink-0 gap-2 pb-1">
            <button
              type="button"
              onClick={() => edit.setEditChatToggle(!edit.editChatToggle)}
              className={buttonClasses("secondary")}
            >
              {edit.editChatToggle ? "Abbrechen" : "Bearbeiten"}
            </button>
            {edit.editChatToggle && (
              <button
                type="button"
                onClick={() => edit.setSaveChatToggle(true)}
                className={buttonClasses("primary")}
              >
                Speichern
                {(edit.isUpdateChatLoading.titleDesc ||
                  edit.isUpdateChatLoading.membersRights) && (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default SingleChatTabs;
