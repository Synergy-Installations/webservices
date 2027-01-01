"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Eye,
  History,
  Maximize2,
  MessageCircleQuestion,
  Paperclip,
  SquarePen,
  X,
} from "lucide-react";
import { useDropzone } from "react-dropzone";
import type { OrderRole } from "@com.synergy/frontend-backend-dashboard/access";
import type { AssistantPlace } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/page";
import {
  FIND_SUBMIT,
  GO_ON,
  LOOK_AT_LIST,
  SORT_FILES,
  startQuestions,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/startQuestions";
import { isChapterCard } from "@com.synergy/frontend-backend-dashboard/tour/chapterCard";
import { isImportCard } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/importChoice";
import {
  type SubmitOption,
  submitOptions,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/submitChoice";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { AssistantInput } from "../../assistant/AssistantInput";
import { AssistantMessages } from "../../assistant/AssistantMessages";
import { ENGLISH, GERMAN } from "../../assistant/look";
import type { AssistantQuestion } from "../../assistant/session";
import { buttonClasses, focusRing } from "../shared/page/classes";
import type { AssistantLayout } from "./assistantLayout";
import { FileTray } from "./FileTray";
import { goesOn } from "./goesOn";
import { PastChats } from "./PastChats";
import type { ResultLink } from "./resultLink";
import type { NewFiles } from "./useFiles";
import { useListUpload } from "./useListUpload";
import type { Talk } from "./useTalk";
import { useLanguage, useT } from "../shared/language/useT";
import { ChapterButton } from "../tour/ChapterButton";
import type { Exercise } from "../tour/context";
import { ExerciseStrip } from "../tour/ExerciseStrip";

const WELCOME: Record<OrderRole, string> = {
  office:
    "Fragen Sie nach allem, was im Dashboard steht, oder sagen Sie, was zu tun ist. Geändert wird erst, was Sie bestätigen.",
  crew: "Fragen Sie nach Terminen und Aufträgen, oder lassen Sie Stunden eintragen. Geändert wird erst, was Sie bestätigen.",
  customer:
    "Fragen Sie nach dem Stand Ihrer Anfrage. Der Assistent liest nur, was Sie hier auch selbst sehen.",
  guest:
    "Fragen Sie nach Ihren Aufgaben und Nachrichten. Geändert wird erst, was Sie bestätigen.",
};

const HeaderButton = ({
  label,
  isPressed,
  place,
  onClick,
  children,
}: {
  label: string;
  isPressed?: boolean;
  /** Its name for the „Rundgang“. */
  place?: string;
  onClick: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={isPressed}
    data-tour={place}
    aria-label={label}
    title={label}
    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 ${focusRing}`}
  >
    {children}
  </button>
);

/** The words that came with the files, unless they were ours. */
function lastAsked(
  messages: Talk["messages"],
  ours: string
): string | undefined {
  const asked = messages.filter(({ role }) => role === "user").pop();
  const first = asked?.parts[0];
  return first?.type === "text" && first.text !== ours ? first.text : undefined;
}

const SubmitChoice = ({
  options,
  onChoose,
}: {
  options: SubmitOption[];
  onChoose: (submitId: string) => void;
}) => {
  const t = useT();
  return (
    <ul
      aria-label={t("Anfrage für die Dateien")}
      className="flex flex-col gap-2"
    >
      {options.map(({ submitId, title }) => (
        <li key={submitId}>
          <button
            type="button"
            onClick={() => onChoose(submitId)}
            className={buttonClasses("secondary", "w-full !justify-start")}
          >
            <span className="min-w-0 truncate">{title}</span>
          </button>
        </li>
      ))}
    </ul>
  );
};

/** To what a card has just made. */
const Result = ({
  link: { label, href, newSubmitId },
  hasFiles,
  onChooseSubmit,
}: {
  link: ResultLink;
  hasFiles: boolean;
  onChooseSubmit: (submitId: string) => void;
}) => {
  const t = useT();
  return newSubmitId && hasFiles ? (
    <button
      type="button"
      onClick={() => onChooseSubmit(newSubmitId)}
      className={buttonClasses("secondary", "w-full")}
    >
      {t(`${label} und Dateien mitnehmen`)}
    </button>
  ) : (
    <Link href={href} className={buttonClasses("secondary", "w-full")}>
      {t(label)}
    </Link>
  );
};

interface ConversationProps {
  place: AssistantPlace;
  role: OrderRole;
  layout: AssistantLayout;
  /** A step of the „Rundgang“ that happens here. */
  exercise: Exercise | null;
  talk: Talk;
  files: NewFiles;
  /** A question was asked. */
  onAsk: () => void;
  /** Files were chosen to be sorted at once, when they have arrived. */
  onSortNext: () => void;
  /**
   * Goes on in this Anfrage, with the files that wait and what the person has
   * said about them.
   */
  onChooseSubmit: (submitId: string, said?: string) => void;
  /** An earlier conversation goes on, here or in another Anfrage. */
  onResumed: (submitId: string | null) => void;
  onOpen: () => void;
  onClose: () => void;
}

/** The conversation with its heading and the field below. */
export const Conversation = ({
  place,
  role,
  layout,
  exercise,
  talk,
  files,
  onAsk,
  onSortNext,
  onChooseSubmit,
  onResumed,
  onOpen,
  onClose,
}: ConversationProps) => {
  const t = useT();
  const texts = useLanguage() === "en" ? ENGLISH : GERMAN;
  const isInSubmit = !!place.submitId;
  const ask = (question: AssistantQuestion, withAll = false): boolean => {
    const added = files.forQuestion(withAll);
    const isSent = talk.ask({
      ...question,
      files: added.names,
      data: { ...question.data, ...added.data },
    });
    if (isSent) {
      added.told();
      onAsk();
    }
    return isSent;
  };

  const lists = useListUpload(files, (importId) =>
    ask({ text: t(LOOK_AT_LIST), data: { importId } })
  );

  // Chosen with „Dateien einsortieren“ they are sorted without another click;
  // dropped or added they wait for a word or „Einsortieren“.
  const sortsNext = useRef(false);
  const {
    getRootProps,
    getInputProps,
    rootRef: content,
    isDragActive,
    open: chooseFiles,
  } = useDropzone({
    noClick: true,
    noKeyboard: true,
    useFsAccessApi: false,
    disabled: !files.mayAdd,
    onDrop: (dropped) => {
      if (!dropped.length) return;
      files.add(dropped);
      if (sortsNext.current) onSortNext();
      sortsNext.current = false;
    },
    onFileDialogCancel: () => {
      sortsNext.current = false;
    },
  });
  const sort = () => {
    if (files.list.length) {
      ask({ text: t(isInSubmit ? SORT_FILES : FIND_SUBMIT) }, true);
      return;
    }
    sortsNext.current = true;
    chooseFiles();
  };
  const { messages, phase, failure, info } = talk;
  // The „Rundgang“ has its own „Weiter“, to the next step.
  const mayGoOn =
    !exercise && phase === "ready" && !failure && goesOn(messages);
  const [isPast, setIsPast] = useState(false);
  const isCard = layout === "card";
  const isWindow = layout === "window";
  const height = isCard ? "max-h-[24rem]" : "min-h-0 flex-1";
  const startAnew = () => {
    files.forget();
    void talk.reset();
  };

  // Shown again or larger, the list would start at its top; and whoever has
  // opened the window wants to write. Not on a phone: its keyboard would
  // cover the conversation.
  useEffect(() => {
    const thread = content.current?.querySelector('[role="log"]');
    if (thread) thread.scrollTop = thread.scrollHeight;
    if (isWindow && !window.matchMedia("(pointer: coarse)").matches) {
      content.current
        ?.querySelector<HTMLElement>("form textarea")
        ?.focus({ preventScroll: true });
    }
  }, [content, isWindow, layout]);

  return (
    <div
      {...getRootProps()}
      onKeyDown={(event) => {
        if (event.key === "Escape" && isWindow) onClose();
      }}
      className="relative flex h-full min-h-0 flex-col"
    >
      <input {...getInputProps({ "aria-label": t("Dateien auswählen") })} />
      {isDragActive && (
        <p className="pointer-events-none absolute inset-2 z-10 flex items-center justify-center rounded-xl border-2 border-dashed border-cyan-700 bg-cyan-50/95 px-4 text-center text-base font-semibold text-cyan-900">
          {t("Dateien hier loslassen")}
        </p>
      )}
      <div className="flex min-h-[3.25rem] shrink-0 items-center gap-1 border-b border-gray-200 pl-4 pr-1">
        <h2 className="flex min-w-0 flex-1 items-center gap-2 text-base font-semibold text-gray-900">
          <MessageCircleQuestion
            className="h-5 w-5 shrink-0 text-gray-500"
            aria-hidden="true"
          />
          {t("Assistent")}
        </h2>
        <HeaderButton
          label={t("Frühere Gespräche")}
          isPressed={isPast}
          place="assistant-past"
          onClick={() => setIsPast(!isPast)}
        >
          <History className="h-5 w-5" aria-hidden="true" />
        </HeaderButton>
        {messages.length > 0 && !isPast && (
          <HeaderButton label={t("Neues Gespräch")} onClick={startAnew}>
            <SquarePen className="h-5 w-5" aria-hidden="true" />
          </HeaderButton>
        )}
        {isCard && (
          <HeaderButton label={t("Größer öffnen")} onClick={onOpen}>
            <Maximize2 className="h-5 w-5" aria-hidden="true" />
          </HeaderButton>
        )}
        {isWindow && (
          <HeaderButton label={t("Schließen")} onClick={onClose}>
            <X className="h-5 w-5" aria-hidden="true" />
          </HeaderButton>
        )}
      </div>

      {exercise && (
        <ExerciseStrip
          exercise={exercise}
          talk={talk}
          onDraft={talk.setDraft}
        />
      )}
      {isPast ? (
        <PastChats
          submitId={place.submitId}
          texts={texts}
          officeReads={!!info?.officeReads}
          className={height}
          onBack={() => setIsPast(false)}
          onResumed={(submitId) => {
            setIsPast(false);
            onResumed(submitId);
          }}
        />
      ) : (
        <>
          <AssistantMessages
            texts={texts}
            t={t}
            assistant={{
              ...talk,
              ask: (question) => {
                if (question.text !== t(SORT_FILES)) return ask(question);
                sort();
                return true;
              },
            }}
            className={height}
            welcome={
              <div className="flex flex-col gap-2 text-sm text-gray-600">
                <p>{t(WELCOME[role])}</p>
                {files.mayAdd && (
                  <p>
                    {t(
                      "Neue Dateien und Fotos legt er für Sie an den richtigen Ort."
                    )}
                  </p>
                )}
              </div>
            }
            startQuestions={
              // There the sentence is in the field already.
              exercise
                ? []
                : startQuestions(role, place)
                    .filter(
                      (question) => question !== SORT_FILES || files.mayAdd
                    )
                    .map((question) => t(question))
            }
            renderCard={(card) =>
              isChapterCard(card) ? (
                <ChapterButton card={card} />
              ) : isImportCard(card) ? (
                lists.isPossible && (
                  <button
                    type="button"
                    disabled={phase !== "ready" || lists.isBusy}
                    onClick={() => void lists.start()}
                    className={buttonClasses("primary", "w-full")}
                  >
                    {t("Hochladen und ansehen")}
                  </button>
                )
              ) : (
                <SubmitChoice
                  options={submitOptions(card)}
                  onChoose={(submitId) =>
                    onChooseSubmit(
                      submitId,
                      lastAsked(messages, t(FIND_SUBMIT))
                    )
                  }
                />
              )
            }
            failureAction={
              failure && !failure.canRetry ? (
                <button
                  type="button"
                  onClick={startAnew}
                  className={buttonClasses("secondary")}
                >
                  {t("Neues Gespräch")}
                </button>
              ) : undefined
            }
          />

          {(talk.result || mayGoOn) && (
            <div className="flex shrink-0 gap-2 border-t border-gray-200 px-3 py-2">
              {talk.result && (
                <div className="min-w-0 flex-1">
                  <Result
                    link={talk.result}
                    hasFiles={!isInSubmit && files.list.length > 0}
                    onChooseSubmit={onChooseSubmit}
                  />
                </div>
              )}
              {mayGoOn && (
                <button
                  type="button"
                  onClick={() => ask({ text: t(GO_ON) })}
                  className={buttonClasses("secondary", "shrink-0")}
                >
                  {t("Weiter")}
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
          <FileTray
            files={files}
            lists={lists}
            isInSubmit={isInSubmit}
            isBlocked={phase !== "ready"}
            onSort={sort}
          />

          <div className="shrink-0 border-t border-gray-200 px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            {info?.officeReads && (
              <p className="mb-2 flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-gray-900">
                <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t("Das Büro kann dieses Gespräch lesen")}
              </p>
            )}
            <AssistantInput
              texts={texts}
              draft={talk.draft}
              onDraft={talk.setDraft}
              onAsk={(text) => ask({ text })}
              onStop={talk.stop}
              isRunning={phase === "running"}
              isDisabled={files.isUploading}
            >
              {files.mayAdd && (
                <button
                  type="button"
                  onClick={chooseFiles}
                  aria-label={t("Dateien oder Fotos dazulegen")}
                  title={t("Dateien oder Fotos dazulegen")}
                  className={buttonClasses("quiet", "shrink-0 !px-2")}
                >
                  <Paperclip className="h-5 w-5" aria-hidden="true" />
                </button>
              )}
            </AssistantInput>
            {info && (
              <p className="mt-1.5 text-xs text-gray-600">{t(info.kept)}</p>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default Conversation;
