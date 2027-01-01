"use client";

import { ArrowLeft, Download, History } from "lucide-react";
import { useDeferredValue, useEffect, useId, useRef, useState } from "react";
import {
  useDeletePastChatMutation,
  useGetPastChatQuery,
  useGetPastChatsQuery,
  useRenamePastChatMutation,
  useResumePastChatMutation,
} from "@com.synergy/frontend-backend-dashboard/api/assistant";
import type { ReadChat } from "@com.synergy/frontend-backend-dashboard/assistant/pastChats";
import { MAX_TITLE } from "@com.synergy/frontend-backend-dashboard/assistant/talkText";
import { AssistantMessages, readOnly } from "../../assistant/AssistantMessages";
import type { AssistantTexts } from "../../assistant/look";
import { dayLabel } from "../messages/messageDays";
import {
  ActionButton,
  ProblemText,
  Question,
  QueryState,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { TextField } from "../orders/Field";
import { useDownload } from "../shared/files/useDownload";
import { useT } from "../shared/language/useT";
import { buttonClasses, focusRing } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";

interface PastChatsProps {
  /** The Anfrage that is open; what goes on here is not in the list. */
  submitId: string | null;
  texts: AssistantTexts;
  /** The office may read what is written here about this Anfrage. */
  officeReads: boolean;
  /** Height of the scrolling part. */
  className: string;
  onBack: () => void;
  /** „Weiterführen“: it goes on there. */
  onResumed: (submitId: string | null) => void;
}

/** „Frühere Gespräche“ in the place of the conversation: list and reader. */
export const PastChats = ({
  submitId,
  texts,
  officeReads,
  className,
  onBack,
  onResumed,
}: PastChatsProps) => {
  const t = useT();
  const [openId, setOpenId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const query = useDeferredValue(search.trim());
  const download = useDownload("Das Herunterladen hat nicht geklappt.");

  if (openId) {
    return (
      <PastChatReader
        key={openId}
        chatId={openId}
        texts={texts}
        className={className}
        onBack={() => setOpenId(null)}
        onResumed={onResumed}
      />
    );
  }
  return (
    <>
      <PartHeader
        title={t("Frühere Gespräche")}
        back={t("Zurück zum Gespräch")}
        onBack={onBack}
      />
      <div className={`overflow-y-auto px-3 pb-3 ${className}`}>
        <div className="px-1">
          <TextField
            label={t("In den Gesprächen suchen")}
            type="search"
            value={search}
            maxLength={200}
            onChange={setSearch}
          />
        </div>
        <ChatPage
          submitId={submitId}
          search={query}
          before={null}
          onOpen={setOpenId}
        />
        <div className="mt-3 border-t border-gray-200 px-1 pt-2">
          <ActionButton
            variant="flush"
            className="!ml-0 !px-2"
            icon={Download}
            isBusy={download.isBusy}
            onClick={() =>
              void download.open(
                "/api/dashboard/assistant/chats/download",
                `${t("Gespräche mit dem Assistenten")}.txt`
              )
            }
          >
            {t("Alle herunterladen")}
          </ActionButton>
          <ProblemText>{t(download.problem)}</ProblemText>
          <p className="px-2 text-sm text-gray-600">
            {t(
              officeReads
                ? "Nur Sie sehen diese Liste. Was Sie unter dem Hinweis „Das Büro kann dieses Gespräch lesen“ geschrieben haben, sehen auch die Administratoren."
                : "Nur Sie sehen diese Liste."
            )}
          </p>
        </div>
      </div>
    </>
  );
};

/** Takes the focus, so that the keyboard goes on here. */
const PartHeader = ({
  title,
  back,
  onBack,
}: {
  title: string;
  back: string;
  onBack: () => void;
}) => {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <div className="flex shrink-0 items-center gap-1 py-1 pl-1 pr-3">
      <button
        type="button"
        onClick={onBack}
        aria-label={back}
        title={back}
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 ${focusRing}`}
      >
        <ArrowLeft className="h-5 w-5" aria-hidden="true" />
      </button>
      <h3
        ref={heading}
        tabIndex={-1}
        className="line-clamp-2 min-w-0 flex-1 break-words text-sm font-semibold text-gray-900 focus:outline-none"
      >
        {title}
      </h3>
    </div>
  );
};

const metaOf = (
  { lastAt, project }: Pick<ReadChat, "lastAt" | "project">,
  t: ReturnType<typeof useT>
): string =>
  [t(dayLabel(lastAt, new Date())), project ?? t("Ohne Projekt")].join(" · ");

/** A page of the list; the next one is another of these below it. */
const ChatPage = ({
  submitId,
  search,
  before,
  onOpen,
}: {
  submitId: string | null;
  search: string;
  before: string | null;
  onOpen: (id: string) => void;
}) => {
  const t = useT();
  const query = useGetPastChatsQuery(
    { submitId, search, before },
    { refetchOnMountOrArgChange: true }
  );
  const [longerFor, setLongerFor] = useState<string | null>(null);
  // While somebody types, the last answer stays.
  const page = (query.currentData ?? (query.isError ? undefined : query.data))
    ?.data;
  if (!page) {
    return (
      <div className="px-1 py-3">
        <QueryState
          query={query}
          failed={t("Die Gespräche konnten nicht geladen werden.")}
        />
      </div>
    );
  }
  const { chats, next } = page;
  if (!chats.length && !before) {
    return search ? (
      <p role="status" className="px-1 py-3 text-sm text-gray-600">
        {t("Dazu gibt es kein Gespräch.")}
      </p>
    ) : (
      <EmptyState icon={History} title={t("Noch keine früheren Gespräche")}>
        {t("Mit „Neues Gespräch“ kommt das jetzige hierher.")}
      </EmptyState>
    );
  }
  return (
    <>
      <ul className="mt-2">
        {chats.map((chat) => (
          <li key={chat.id}>
            <button
              type="button"
              onClick={() => onOpen(chat.id)}
              className={`flex min-h-[44px] w-full flex-col justify-center rounded-lg px-2 py-2 text-left hover:bg-gray-50 ${focusRing}`}
            >
              <span className="line-clamp-2 break-words text-sm font-medium text-gray-900">
                {chat.title}
              </span>
              <span className="line-clamp-1 break-words text-sm text-gray-600">
                {metaOf(chat, t)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {next &&
        (longerFor === search ? (
          <ChatPage
            key={search}
            submitId={submitId}
            search={search}
            before={next}
            onOpen={onOpen}
          />
        ) : (
          <ActionButton
            variant="quiet"
            className="!px-2"
            onClick={() => setLongerFor(search)}
          >
            {t("Ältere anzeigen")}
          </ActionButton>
        ))}
    </>
  );
};

/** One conversation to read, with all that can be done with it. */
const PastChatReader = ({
  chatId,
  texts,
  className,
  onBack,
  onResumed,
}: Pick<PastChatsProps, "texts" | "className" | "onBack" | "onResumed"> & {
  chatId: string;
}) => {
  const t = useT();
  const query = useGetPastChatQuery(chatId, {
    refetchOnMountOrArgChange: true,
  });
  const chat = query.currentData?.data;
  const [name, setName] = useState<string | null>(null);
  const [doing, setDoing] = useState<"rename" | "delete" | null>(null);
  const [resume, resuming] = useResumePastChatMutation();
  const [remove, removing] = useDeletePastChatMutation();
  const problem = resuming.error ?? removing.error;
  const back = (
    <PartHeader
      key={chat ? "chat" : "none"}
      title={name ?? chat?.title ?? t("Früheres Gespräch")}
      back={t("Zurück zur Liste")}
      onBack={onBack}
    />
  );
  if (!chat) {
    const isGone = (query.error as { status?: unknown } | undefined)?.status;
    return (
      <>
        {back}
        <div className="px-4 pb-4">
          {isGone === 404 ? (
            <p role="alert" className="text-sm text-gray-900">
              {t("Dieses Gespräch gibt es nicht mehr.")}
            </p>
          ) : (
            <QueryState
              query={query}
              failed={t("Das Gespräch konnte nicht geladen werden.")}
            />
          )}
        </div>
      </>
    );
  }
  return (
    <>
      {back}
      <p className="shrink-0 border-b border-gray-200 px-4 pb-2 text-sm text-gray-600">
        {metaOf(chat, t)}
        <span className="block">{t(chat.kept)}</span>
      </p>
      <AssistantMessages
        texts={texts}
        t={t}
        assistant={readOnly(chat.messages)}
        isReadOnly
        className={className}
      />
      <div className="shrink-0 border-t border-gray-200 px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <ProblemText className="mb-2">
          {!!problem && t(problemOf(problem).message)}
        </ProblemText>
        {doing === "delete" ? (
          <Question
            variant="danger"
            confirm={t("Ja, löschen")}
            isBusy={removing.isLoading}
            onCancel={() => setDoing(null)}
            onConfirm={async () => {
              if (!("error" in (await remove(chatId)))) onBack();
            }}
          >
            {t(
              "Dieses Gespräch löschen? Das lässt sich nicht rückgängig machen. Was Sie damit im Projekt gemacht haben, bleibt."
            )}
          </Question>
        ) : doing === "rename" ? (
          <RenameForm
            chatId={chatId}
            title={name ?? chat.title}
            onDone={(title) => {
              if (title) setName(title);
              setDoing(null);
            }}
          />
        ) : (
          <div className="flex flex-wrap gap-2">
            <ActionButton
              variant="primary"
              isBusy={resuming.isLoading}
              onClick={async () => {
                const answer = await resume(chatId);
                if (answer.data) onResumed(answer.data.data.submitId);
              }}
            >
              {t("Weiterführen")}
            </ActionButton>
            <ActionButton variant="quiet" onClick={() => setDoing("rename")}>
              {t("Umbenennen")}
            </ActionButton>
            <ActionButton variant="quiet" onClick={() => setDoing("delete")}>
              {t("Löschen")}
            </ActionButton>
          </div>
        )}
      </div>
    </>
  );
};

const RenameForm = ({
  chatId,
  title,
  onDone,
}: {
  chatId: string;
  title: string;
  /** Null: it keeps its name. */
  onDone: (title: string | null) => void;
}) => {
  const t = useT();
  const id = useId();
  const [text, setText] = useState(title);
  const [rename, { isLoading, error }] = useRenamePastChatMutation();
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (!text.trim() || isLoading) return;
        const answer = await rename({ chatId, title: text.trim() });
        if (answer.data) onDone(answer.data.data.title);
      }}
    >
      <TextField
        id={id}
        label={t("Name des Gesprächs")}
        value={text}
        maxLength={MAX_TITLE}
        autoFocus
        onChange={setText}
      />
      <ProblemText className="mt-2">
        {!!error && t(problemOf(error).message)}
      </ProblemText>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={isLoading || !text.trim()}
          className={buttonClasses("primary")}
        >
          {t("Speichern")}
        </button>
        <ActionButton
          variant="quiet"
          disabled={isLoading}
          onClick={() => onDone(null)}
        >
          {t("Abbrechen")}
        </ActionButton>
      </div>
    </form>
  );
};

export default PastChats;
