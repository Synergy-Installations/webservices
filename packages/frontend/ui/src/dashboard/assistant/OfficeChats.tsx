"use client";

import { ArrowLeft, MessageCircleQuestion } from "lucide-react";
import { useState } from "react";
import {
  useGetOfficeChatQuery,
  useGetOfficeChatsQuery,
} from "@com.synergy/frontend-backend-dashboard/api/assistant";
import { AssistantMessages, readOnly } from "../../assistant/AssistantMessages";
import { ENGLISH, GERMAN } from "../../assistant/look";
import { dayLabel } from "../messages/messageDays";
import { ActionButton, QueryState } from "../offers/fields";
import { useLanguage, useT } from "../shared/language/useT";
import { focusRing } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { ModalWindow } from "../shared/page/ModalDialog";

/**
 * What others have asked the assistant about this Anfrage, for
 * administrators (switch `assistantOfficeReads`). Only from where the notice
 * stood above the field; opening one goes into the Änderungsprotokoll.
 */
export const OfficeChats = ({
  submitId,
  onClose,
}: {
  submitId: string;
  onClose: () => void;
}) => {
  const t = useT();
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <ModalWindow
      title={t("Gespräche mit dem Assistenten")}
      onClose={onClose}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl rounded-2xl"
    >
      {openId ? (
        <Reader
          submitId={submitId}
          chatId={openId}
          onBack={() => setOpenId(null)}
        />
      ) : (
        <List submitId={submitId} onOpen={setOpenId} />
      )}
    </ModalWindow>
  );
};

/** Who and when; what was said only after a click. */
const List = ({
  submitId,
  onOpen,
}: {
  submitId: string;
  onOpen: (id: string) => void;
}) => {
  const t = useT();
  const query = useGetOfficeChatsQuery(submitId, {
    refetchOnMountOrArgChange: true,
  });
  const chats = query.currentData?.data;
  if (!chats) {
    return (
      <QueryState
        query={query}
        failed={t("Die Gespräche konnten nicht geladen werden.")}
      />
    );
  }
  return (
    <>
      <p className="mb-3 text-sm text-gray-600">
        {t(
          "Zu lesen ist nur, was geschrieben wurde, seit der Hinweis darüber steht. Jedes Öffnen kommt ins Änderungsprotokoll."
        )}
      </p>
      {!chats.length ? (
        <EmptyState
          icon={MessageCircleQuestion}
          title={t("Noch kein Gespräch zum Lesen")}
        />
      ) : (
        <ul className="divide-y divide-gray-200">
          {chats.map(({ id, name, lastAt, questions, hasLeft }) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => onOpen(id)}
                className={`flex min-h-[44px] w-full flex-col justify-center rounded-lg px-2 py-2 text-left hover:bg-gray-50 ${focusRing}`}
              >
                <span className="break-words text-sm font-medium text-gray-900">
                  {name || t("Ohne Namen")}
                </span>
                <span className="text-sm text-gray-600">
                  {[
                    t(dayLabel(lastAt, new Date())),
                    t(questions === 1 ? "1 Frage" : `${questions} Fragen`),
                    hasLeft && t("nicht mehr in der Firma"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
};

const Reader = ({
  submitId,
  chatId,
  onBack,
}: {
  submitId: string;
  chatId: string;
  onBack: () => void;
}) => {
  const t = useT();
  const texts = useLanguage() === "en" ? ENGLISH : GERMAN;
  // Once for each time it is opened: every answer is written down.
  const query = useGetOfficeChatQuery({ submitId, chatId });
  const chat = query.currentData?.data;
  return (
    <>
      <ActionButton
        variant="quiet"
        className="-ml-2 mb-2 !px-2"
        icon={ArrowLeft}
        onClick={onBack}
      >
        {t("Zurück zur Liste")}
      </ActionButton>
      {!chat ? (
        <QueryState
          query={query}
          failed={t("Das Gespräch konnte nicht geladen werden.")}
        />
      ) : (
        <>
          <p className="text-sm text-gray-600">
            {[
              chat.name || t("Ohne Namen"),
              t(dayLabel(chat.lastAt, new Date())),
            ].join(" · ")}
          </p>
          <AssistantMessages
            texts={{ ...texts, you: chat.name || texts.you }}
            t={t}
            assistant={readOnly(chat.messages)}
            isReadOnly
            className="max-h-[60dvh] !px-1"
          />
        </>
      )}
    </>
  );
};

export default OfficeChats;
