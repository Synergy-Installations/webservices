"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { MessageCircleQuestion } from "lucide-react";
import { useGetAssistantStatusQuery } from "@com.synergy/frontend-backend-dashboard/api/assistant";
import { placeOf } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/page";
import { ASSISTANT_FEATURES } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/roles";
import { SORT_FILES } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/startQuestions";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import {
  usePathname,
  useRouter,
} from "@com.synergy/frontend-shared-internationalization/routing";
import { buttonClasses } from "../shared/page/classes";
import {
  type AssistantLayout,
  assistantLayout,
  BESIDE_FROM_PX,
  COLUMN_FROM_PX,
  isBottomBusy,
  WINDOW_FROM_PX,
} from "./assistantLayout";
import { Conversation } from "./Conversation";
import { useIsWide } from "./useWindowWidth";
import { type NewFiles, useFiles } from "./useFiles";
import { useTalk } from "./useTalk";
import { useT } from "../shared/language/useT";
import { type Exercise, useTour } from "../tour/context";

interface SlotValue {
  layout: AssistantLayout | null;
  conversation: ReactNode;
}

const SlotContext = createContext<SlotValue>({
  layout: null,
  conversation: null,
});

const LOOKS: Record<"card" | "column" | "window", string> = {
  card: "rounded-xl border shadow-sm",
  column:
    "fixed bottom-0 right-0 top-[calc(3.5rem+var(--notice-height,0px))] z-30 w-[25rem] border-l",
  window: [
    // The whole page on a phone, above the menu.
    "visible fixed inset-0 z-[60]",
    "sm:inset-auto sm:bottom-4 sm:right-4 sm:z-40 sm:h-[min(42rem,calc(100dvh-5.5rem-var(--notice-height,0px)))] sm:w-[25rem] sm:rounded-2xl sm:border sm:shadow-xl",
    "xl:bottom-0 xl:right-0 xl:top-[calc(3.5rem+var(--notice-height,0px))] xl:h-auto xl:rounded-none xl:border-y-0 xl:border-r-0 xl:shadow-none",
  ].join(" "),
};

const lookOf = (layout: "card" | "column" | "window") =>
  `border-gray-200 bg-white ${LOOKS[layout]}`;

/** With a stored answer nothing is uploaded: an invented list lies there. */
const filesOf = (exercise: Exercise, files: NewFiles): NewFiles => ({
  ...files,
  list: [],
  mayAdd: false,
  isUploading: false,
  forQuestion: () => ({
    names: exercise.files.map(({ name }) => ({ name })),
    data: {},
    told: () => {},
  }),
});

/**
 * The place on the overview of an Anfrage, above the contact. Opened larger,
 * it stays the same element, so nothing typed into it is lost.
 */
export const AssistantSlot = ({ className = "" }: { className?: string }) => {
  const t = useT();
  const { layout, conversation } = useContext(SlotContext);
  if (layout !== "card" && layout !== "window") return null;
  return (
    <section
      aria-label={t("Assistent")}
      className={`${lookOf(layout)} ${className}`}
    >
      {conversation}
    </section>
  );
};

/**
 * The assistant on every page of the dashboard: a card or a column on the
 * overview of an Anfrage, elsewhere a button that opens a window. Whoever has
 * no assistant sees the pages as they were.
 */
export const AssistantProvider = ({ children }: { children: ReactNode }) => {
  const t = useT();
  const pathname = usePathname();
  const { exercise, setInWindow, windowWanted, chapter, isRunning, step } =
    useTour();
  // In the „Rundgang“ it is about its project, whatever page is open.
  const about = exercise
    ? exercise.submitId
      ? `/dashboard/submits/${exercise.submitId}`
      : "/dashboard"
    : pathname;
  const place = useMemo(() => placeOf(about), [about]);
  const { submitId, page } = place;

  const { isOn } = useFeatures();
  const { currentData, isError } = useGetAssistantStatusQuery(submitId, {
    skip: !ASSISTANT_FEATURES.some(isOn),
  });
  const status = !isError && currentData?.data;

  const [isOpen, setIsOpen] = useState(false);
  const isColumnWide = useIsWide(COLUMN_FROM_PX);
  const layout = exercise
    ? // Also where the assistant is off: then the answers are stored ones.
      isOpen
      ? "window"
      : "button"
    : status && status.isOn
      ? assistantLayout({ page, isOpen, isColumnWide })
      : null;

  const talk = useTalk({
    submitId,
    page: about,
    isShown: !!layout && layout !== "button",
    exercise,
  });
  const ownFiles = useFiles(submitId, talk.wasShown && !exercise?.saved);
  const files = useMemo(
    () => (exercise?.saved ? filesOf(exercise, ownFiles) : ownFiles),
    [exercise, ownFiles]
  );

  // Files that were chosen to be sorted: the question goes out when they have
  // arrived, in the Anfrage they belong to.
  const [sortNext, setSortNext] = useState<{
    submitId: string | null;
    text: string;
  } | null>(null);
  useEffect(() => {
    if (sortNext?.submitId !== submitId) return;
    if (!talk.wasShown || talk.phase !== "ready" || files.isUploading) return;
    const added = files.forQuestion(true);
    if (!added.names.length) return;
    setSortNext(null);
    const { names, data, told } = added;
    if (talk.ask({ text: sortNext.text, files: names, data })) told();
  }, [files, sortNext, submitId, talk]);

  const router = useRouter();
  const goOnIn = (target: string, said = t(SORT_FILES)) => {
    if (files.list.length) {
      setSortNext({ submitId: target, text: said });
      files.assign(target);
    }
    router.push(`/dashboard/submits/${target}`);
  };

  // „Weiterführen“ also goes to another page; the conversation is open there.
  const opensNext = useRef(false);
  const resume = (target: string | null) => {
    if (target === submitId) {
      void talk.reload();
      return;
    }
    opensNext.current = true;
    router.push(target ? `/dashboard/submits/${target}` : "/dashboard");
  };

  // Whoever talks on the overview and goes on to another tab keeps the
  // conversation in sight, if there is room beside the page. On a phone the
  // window would hide the page someone has just opened.
  const isTalking = useRef(false);
  useEffect(() => {
    if (page === "overview" || !isTalking.current) return;
    isTalking.current = false;
    if (window.matchMedia(`(min-width: ${BESIDE_FROM_PX}px)`).matches) {
      setIsOpen(true);
    }
  }, [page]);
  useEffect(() => {
    if (opensNext.current) {
      opensNext.current = false;
      setIsOpen(true);
    } else if (!window.matchMedia(`(min-width: ${WINDOW_FROM_PX}px)`).matches) {
      setIsOpen(false);
    }
  }, [pathname]);

  // Each step there opens the window; a step on the page gives the view back.
  const exerciseKey = exercise?.key;
  const hadExercise = useRef(false);
  useEffect(() => {
    if (exerciseKey) setIsOpen(true);
    else if (hadExercise.current) setIsOpen(false);
    hadExercise.current = !!exerciseKey;
  }, [exerciseKey, windowWanted]);
  // A chapter can also begin in an answer. On a phone the window covers the
  // page that it is about.
  const pageStep =
    isRunning && step && !step.isInAssistant
      ? `${chapter?.key}/${step.key}`
      : null;
  useEffect(() => {
    if (
      pageStep &&
      !window.matchMedia(`(min-width: ${WINDOW_FROM_PX}px)`).matches
    ) {
      setIsOpen(false);
    }
  }, [pageStep]);
  useEffect(
    () => setInWindow(!!exerciseKey && isOpen),
    [exerciseKey, isOpen, setInWindow]
  );

  const button = useRef<HTMLButtonElement>(null);
  const [wasClosed, setWasClosed] = useState(false);
  useEffect(() => {
    if (!wasClosed) return;
    button.current?.focus();
    setWasClosed(false);
  }, [wasClosed]);
  const close = () => {
    isTalking.current = false;
    setIsOpen(false);
    setWasClosed(true);
  };

  const role = exercise?.role ?? (status ? status.role : null);
  const conversation = role && layout && (
    <Conversation
      key={exerciseKey ?? submitId ?? "all"}
      place={place}
      role={role}
      exercise={exercise}
      layout={layout}
      talk={talk}
      files={files}
      onSortNext={() => setSortNext({ submitId, text: t(SORT_FILES) })}
      onChooseSubmit={goOnIn}
      onResumed={resume}
      onAsk={() => {
        setSortNext(null);
        isTalking.current = page === "overview" && !exercise;
      }}
      onOpen={() => setIsOpen(true)}
      onClose={close}
    />
  );
  // The card on the overview grows in its place; everything else stands here.
  const isInSlot = page === "overview" && layout !== "column" && !exercise;
  const isPanel = layout === "column" || layout === "window";
  return (
    <SlotContext.Provider
      value={{ layout: isInSlot ? layout : null, conversation }}
    >
      {/* The page makes room instead of lying under the panel. */}
      <div
        className={`peer h-full ${isPanel ? "xl:pr-[25rem]" : ""} ${
          // With the keyboard open it would show through below the panel.
          layout === "window" ? "max-sm:invisible" : ""
        } ${
          // For lists that end above the button (messages).
          layout === "button" ? "[--assistant-button:3.5rem]" : ""
        }`}
      >
        {children}
      </div>

      {!isInSlot && layout && (isPanel || talk.wasShown) && (
        <aside
          aria-label={t("Assistent")}
          // Closed, it keeps what was typed.
          className={isPanel ? lookOf(layout) : "hidden"}
        >
          {conversation}
        </aside>
      )}

      {layout === "button" && (
        <button
          ref={button}
          type="button"
          onClick={() => setIsOpen(true)}
          className={buttonClasses(
            "secondary",
            // On a phone the keyboard leaves no room next to a text field.
            // Above a notice of the company (CompanyNotice), and gone while the
            // app asks about notifications (app/Bridge).
            `peer-has-[:is(input,textarea):focus]:max-sm:hidden [body:has([data-app-question])_&]:hidden [body:has([data-bottom-notice])_&]:!bottom-28 fixed right-4 z-30 !rounded-full !border-cyan-700 !text-cyan-800 shadow-lg ${
              isBottomBusy(page)
                ? "bottom-[calc(5.5rem+env(safe-area-inset-bottom))]"
                : "bottom-[calc(1rem+env(safe-area-inset-bottom))]"
            }`
          )}
        >
          <MessageCircleQuestion className="h-5 w-5" aria-hidden="true" />
          {t("Assistent")}
        </button>
      )}
    </SlotContext.Provider>
  );
};

export default AssistantProvider;
