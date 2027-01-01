"use client";

import { Paperclip, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { isUndecided } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import type { AssistantSnapshot } from "../../assistant/session";
import { ActionButton, ProblemText } from "../offers/fields";
import { focusRing } from "../shared/page/classes";
import { useT } from "../shared/language/useT";
import { type Exercise, useTour } from "./context";
import { usePlace } from "./usePlace";
import { TourMark } from "./TourMark";
import { useGoal } from "./useGoal";

type Talking = Pick<AssistantSnapshot, "messages" | "phase" | "failure"> & {
  /** False before the first look: nothing is loaded yet. */
  wasShown: boolean;
};

/** How far the question of this step is. */
export function exerciseState(
  { messages, phase, failure }: Omit<Talking, "wasShown">,
  /** Messages that were there before. */
  before: number
): "asking" | "waiting" | "failed" | "card" | "done" {
  const own = messages.slice(before);
  if (!own.some(({ role }) => role === "user")) return "asking";
  if (failure) return "failed";
  if (phase !== "ready") return "waiting";
  const last = own[own.length - 1];
  if (last?.role !== "assistant") return "waiting";
  const isWaiting = last.parts.some(
    (part) =>
      part.type === "proposal" &&
      (isUndecided(part.proposal) || part.proposal.state === "running")
  );
  return isWaiting ? "card" : "done";
}

const HINTS = {
  asking:
    "Der Satz steht schon unten im Feld. Ändern Sie ihn, wenn Sie wollen, und schicken Sie ihn ab.",
  waiting: "Er arbeitet …",
  failed: "",
  card: "Sehen Sie sich die Karte an. Es passiert erst etwas, wenn Sie dort bestätigen.",
  done: "Geschafft!",
} as const;

/**
 * A step of the „Rundgang“ in the window of the assistant: what to do, and
 * whether Claude answers or a stored answer. It is the real window with the
 * real cards.
 */
export const ExerciseStrip = ({
  exercise,
  talk,
  onDraft,
}: {
  exercise: Exercise;
  talk: Talking;
  onDraft: (text: string) => void;
}) => {
  const t = useT();
  const { act, next, isBusy, problem } = useTour();
  const { step, place, saved, mayAskClaude, files, setSaved } = exercise;
  const { goal } = step;
  const isQuestion = goal.by === "ask";

  // The stored conversation is loaded first: what is in it is not of today.
  const [before, setBefore] = useState<number | null>(null);
  const isSaved = !!saved;
  useEffect(() => setBefore(null), [isSaved]);
  const count = talk.messages.length;
  const isLoaded = talk.wasShown && talk.phase !== "loading";
  useEffect(() => {
    // Fewer than before: „Neues Gespräch“.
    if (isLoaded && (before === null || count < before)) setBefore(count);
  }, [before, count, isLoaded]);

  const sentence = goal.by === "ask" ? t(goal.question) : "";
  const draft = useRef(onDraft);
  draft.current = onDraft;
  useEffect(() => {
    if (sentence) draft.current(sentence);
  }, [isSaved, sentence]);

  const state =
    isQuestion && before !== null ? exerciseState(talk, before) : "asking";
  // Off, or the limit is reached: the tour goes on without Claude.
  const isStuck = state === "failed" && !saved;
  const [wasStuck, setWasStuck] = useState(false);
  useEffect(() => {
    if (!isStuck) return;
    setWasStuck(true);
    setSaved(true);
  }, [isStuck, setSaved]);

  const [isPressed, setIsPressed] = useState(false);
  useGoal({
    stepKey: goal.by === "press" ? exercise.key : null,
    goal,
    page: null,
    place: step.places?.[0] ?? null,
    path: "",
    onDone: () => setIsPressed(true),
  });
  const { box } = usePlace(isPressed ? undefined : step.places);

  const isDone = isQuestion ? state === "done" : isPressed;
  // Once the question is sent, the room belongs to the answer and its card.
  const isShort = isQuestion && ["waiting", "card", "done"].includes(state);
  useEffect(() => {
    if (state !== "card") return;
    // After the note has become short, and the answer is at its end.
    const frame = requestAnimationFrame(() => {
      const cards = document.querySelectorAll('[role="log"] article');
      cards[cards.length - 1]?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [state]);

  const go = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (isDone) go.current?.querySelector("button")?.focus();
  }, [isDone]);

  return (
    <section
      aria-label={t("Rundgang")}
      className="shrink-0 border-b border-gray-200 bg-cyan-50 px-4 py-3 text-sm text-gray-900"
    >
      {box && <TourMark box={box} layer="window" />}
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-gray-700">
            {t(place.chapter)} ·{" "}
            {t(`Schritt ${place.index} von ${place.count}`)}
          </p>
          <h3 className="text-base font-semibold">{t(step.title)}</h3>
        </div>
        <button
          type="button"
          onClick={() => void act({ do: "pause" })}
          aria-label={t("Rundgang später fortsetzen")}
          title={t("Rundgang später fortsetzen")}
          className={`-mr-3 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-cyan-100 ${focusRing}`}
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      {!isShort && <p className="mt-1">{t(step.text)}</p>}
      {!isShort && files.length > 0 && (
        <p className="mt-2 flex items-center gap-2">
          <Paperclip className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t("Liegt bei:")} {files.map(({ name }) => name).join(", ")}
        </p>
      )}
      <p role="status" className="mt-1 font-medium">
        {isQuestion ? t(HINTS[state]) : isPressed ? t("Geschafft!") : ""}
      </p>
      {saved && (
        <p className="mt-2 rounded-lg bg-white px-3 py-2">
          <strong className="font-semibold">
            {t("Beispiel: gespeicherte Antwort, alles erfunden.")}
          </strong>
          {!isShort && (
            <>
              {" "}
              {t(
                wasStuck
                  ? "Der Assistent kann hier gerade nicht selbst antworten."
                  : "Sie kostet nichts und passt nur zu diesem Satz."
              )}
            </>
          )}
        </p>
      )}
      <ProblemText className="mt-2">{t(problem)}</ProblemText>
      <div ref={go} className="mt-2 flex flex-wrap gap-2">
        {isDone ? (
          <ActionButton variant="primary" isBusy={isBusy} onClick={next}>
            {t("Weiter")}
          </ActionButton>
        ) : (
          <ActionButton variant="quiet" isBusy={isBusy} onClick={next}>
            {t("Schritt auslassen")}
          </ActionButton>
        )}
        {isQuestion && !isShort && (
          <>
            {!saved && (
              <ActionButton variant="quiet" onClick={() => setSaved(true)}>
                {t("Gespeicherte Antwort nehmen (kostenlos)")}
              </ActionButton>
            )}
            {saved && mayAskClaude && !wasStuck && (
              <ActionButton variant="quiet" onClick={() => setSaved(false)}>
                {t("Echte Antwort holen")}
              </ActionButton>
            )}
          </>
        )}
      </div>
    </section>
  );
};

export default ExerciseStrip;
