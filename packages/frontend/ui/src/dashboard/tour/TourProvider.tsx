"use client";

import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  useChangeTourMutation,
  useGetTourQuery,
} from "@com.synergy/frontend-backend-dashboard/api/tour";
import { placeOf } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/page";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import {
  chapterAbout,
  filled,
  findChapter,
  type TourKind,
} from "@com.synergy/frontend-backend-dashboard/tour/chapters";
import type { TourAction } from "@com.synergy/frontend-backend-dashboard/tour/state";
import type { OrderRole } from "@com.synergy/frontend-backend-dashboard/access";
import { usePathname } from "@com.synergy/frontend-shared-internationalization/routing";
import { settingsProblem } from "../settings/settingsProblem";
import { useT } from "../shared/language/useT";
import { type Exercise, TourContext, type TourValue } from "./context";
import { savedTransport } from "./savedTransport";
import { TourNotes } from "./TourNotes";
import { TourPanel } from "./TourPanel";
import { useGoal } from "./useGoal";
import { useIsHere } from "./useIsHere";

const ROLES: Record<TourKind, OrderRole> = {
  admin: "office",
  office: "office",
  crew: "crew",
  guest: "guest",
  customer: "customer",
};

/** The list that is added in the chapter about the import; it is invented. */
const SAMPLE_LIST = [{ name: "kunden-beispiel.xlsx" }];
const NO_FILES: Exercise["files"] = [];

const FAILED = "Das hat nicht geklappt. Bitte gleich noch einmal versuchen.";

const BEGINS: readonly TourAction["do"][] = ["start", "resume", "chapter"];

/**
 * „Rundgang“ over the real pages: keeps how far the person is, notices what
 * they have done and shows what comes next. Without the function the pages
 * are as they were.
 */
export const TourProvider = ({ children }: { children: ReactNode }) => {
  const t = useT();
  const path = usePathname();
  const isOn = useFeatures().isOn("tour");
  const { currentData } = useGetTourQuery(undefined, { skip: !isOn });
  const tour = isOn ? currentData?.data : undefined;
  const state = tour?.state;
  const [change, { isLoading: isBusy }] = useChangeTourMutation();
  const [problem, setProblem] = useState<string | null>(null);
  const [isHere, setIsHere] = useIsHere();
  /** What was just brought to its end, to say so. */
  const [ended, setEnded] = useState<"chapter" | "tour" | null>(null);

  /** Only one chapter was wanted, not all of them. */
  const wasOne = useRef(false);
  const isOne = !!tour?.state.after;
  useEffect(() => {
    if (state?.status === "running") wasOne.current = isOne;
  });

  const act = useCallback(
    async (action: TourAction): Promise<boolean> => {
      setProblem(null);
      setEnded(null);
      const result = await change(action);
      if ("error" in result) {
        setProblem(settingsProblem(result.error, FAILED).message);
        return false;
      }
      const { state } = result.data.data;
      if (BEGINS.includes(action.do)) setIsHere(state.status === "running");
      else if (action.do !== "next") setIsHere(false);
      if (state.status !== "running" && action.do !== "later") {
        setIsHere(false);
        if (action.do === "next") {
          setEnded(wasOne.current ? "chapter" : "tour");
        }
      }
      return true;
    },
    [change, setIsHere]
  );

  const chapter = findChapter(state?.chapter);
  const outline = tour?.chapters.find(({ key }) => key === chapter?.key);
  const step = chapter?.steps.find(({ key }) => key === state?.step);
  const isGoing = isHere && state?.status === "running";
  // A function was switched off, or the sample project was removed.
  const isLost =
    isGoing &&
    (!step ||
      !outline?.steps.includes(step.key) ||
      (!tour?.project && ROLES[tour!.viewer.kind] === "office"));
  const triedFor = useRef("");
  useEffect(() => {
    const where = `${state?.chapter}/${state?.step}`;
    if (!isLost || isBusy || triedFor.current === where) return;
    triedFor.current = where;
    void act({ do: "resume" });
  }, [act, isBusy, isLost, state?.chapter, state?.step]);
  const isRunning = isGoing && !isLost;

  // Not the sample: whichever of their own projects they have opened.
  const project = useMemo(() => {
    const given = tour?.project ?? null;
    const open = placeOf(path).submitId;
    return given && !given.isSample && open ? { ...given, id: open } : given;
  }, [path, tour?.project]);

  const stepKey =
    isRunning && chapter && step ? `${chapter.key}/${step.key}` : null;
  const next = useCallback(() => {
    if (!state?.chapter || !state.step) return;
    void act({ do: "next", chapter: state.chapter, step: state.step });
  }, [act, state?.chapter, state?.step]);

  const goal = step?.goal;
  useGoal({
    // What happens in the window is confirmed there, after looking at it.
    stepKey: step?.isInAssistant ? null : stepKey,
    goal,
    page: goal?.by === "open" ? filled(goal.page, project) : null,
    place: step?.places?.[0] ?? null,
    path,
    onDone: next,
  });

  /* The assistant ------------------------------------------------------- */

  const [isSaved, setSaved] = useState(false);
  const [isInWindow, setInWindow] = useState(false);
  const [windowWanted, setWindowWanted] = useState(0);
  const openWindow = useCallback(
    () => setWindowWanted((count) => count + 1),
    []
  );
  const asks = goal?.by === "ask" ? goal : null;
  const mayAskClaude =
    !!asks &&
    !asks.isAlwaysSaved &&
    !!project?.isSample &&
    (tour?.questionsLeft ?? 0) > 0;
  const answer = asks && (isSaved || !mayAskClaude) ? asks.answer : null;
  const saved = useMemo(
    // `stepKey`: the same answer in another chapter is another conversation.
    () => (stepKey && answer ? savedTransport({ answer, t }) : null),
    [answer, stepKey, t]
  );
  const exercise = useMemo<Exercise | null>(() => {
    if (!stepKey || !chapter || !step?.isInAssistant || !outline || !tour) {
      return null;
    }
    return {
      key: stepKey,
      step,
      place: {
        chapter: chapter.title,
        index: outline.steps.indexOf(step.key) + 1,
        count: outline.steps.length,
      },
      role: ROLES[tour.viewer.kind],
      submitId: project?.isSample ? project.id : null,
      saved,
      mayAskClaude,
      files: answer === "import" ? SAMPLE_LIST : NO_FILES,
      setSaved,
    };
  }, [
    answer,
    chapter,
    mayAskClaude,
    outline,
    project,
    saved,
    step,
    stepKey,
    tour,
  ]);

  const value = useMemo<TourValue>(
    () => ({
      tour,
      isRunning,
      chapter,
      step,
      exercise,
      act,
      next,
      isBusy,
      problem,
      setInWindow,
      windowWanted,
      openWindow,
      chapterHere:
        tour &&
        chapterAbout(
          path,
          tour.chapters.flatMap(({ key }) => findChapter(key) ?? [])
        ),
    }),
    [
      act,
      chapter,
      exercise,
      isBusy,
      isRunning,
      next,
      openWindow,
      path,
      problem,
      step,
      tour,
      windowWanted,
    ]
  );

  return (
    <TourContext.Provider value={value}>
      {children}
      {tour &&
        (isRunning && chapter && step && outline ? (
          !(step.isInAssistant && isInWindow) && (
            <TourPanel
              key={stepKey}
              step={step}
              chapter={chapter}
              index={outline.steps.indexOf(step.key) + 1}
              count={outline.steps.length}
              project={project}
            />
          )
        ) : (
          <TourNotes ended={ended} onSeen={() => setEnded(null)} />
        ))}
    </TourContext.Provider>
  );
};

export default TourProvider;
