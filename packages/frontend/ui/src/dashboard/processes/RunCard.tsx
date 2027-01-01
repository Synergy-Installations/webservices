"use client";

import {
  type RunDeed,
  useChangeRunMutation,
  useDecideCardMutation,
  useUndoDeedMutation,
} from "@com.synergy/frontend-backend-dashboard/api/processes";
import {
  CARD_STATES,
  RUN_STATES,
  STEP_STATES,
} from "@com.synergy/frontend-backend-dashboard/processes/run";
import type {
  CardView,
  ProcessRunView,
  RunButton,
  StepView,
} from "@com.synergy/frontend-backend-dashboard/processes/runView";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AskFirst } from "../calendar/AskFirst";
import { ActionButton, ProblemText, TextField } from "../offers/fields";
import { answerText } from "../orders/answerText";
import { buttonClasses, focusRing, linkClasses } from "../shared/page/classes";
import { StatusBadge } from "../shared/page/StatusBadge";
import { useLanguage, useT } from "../shared/language/useT";

import { BlockIcon } from "./blockLook";
import { needsSomebody, RUN_TONES, runSentence } from "./runWords";

const BUTTONS: Record<
  Exclude<RunButton, "answer">,
  { deed: RunDeed; text: string }
> = {
  go: { deed: "go", text: "Nicht länger warten" },
  retry: { deed: "go", text: "Noch einmal versuchen" },
  skip: { deed: "skip", text: "Überspringen" },
  pause: { deed: "pause", text: "Anhalten" },
  resume: { deed: "resume", text: "Fortsetzen" },
  stop: { deed: "stop", text: "Abbrechen" },
};

const useTime = () => {
  const locale = useLanguage() === "en" ? "en-GB" : "de-AT";
  return (at: string) =>
    new Date(at).toLocaleString(locale, {
      dateStyle: "short",
      timeStyle: "short",
      timeZone: "Europe/Vienna",
    });
};
/** Claude is paid in dollars; less than a cent still is something. */
export const useDollars = () => {
  const isEnglish = useLanguage() === "en";
  return (amount: number) => {
    const text = Math.max(amount, 0.01).toFixed(2);
    return isEnglish ? text : text.replace(".", ",");
  };
};

/** What the assistant proposes: done after a click, in one's own name. */
const Proposal = ({
  submitId,
  runId,
  card,
  mayManage,
}: {
  submitId: string;
  runId: string;
  card: CardView;
  mayManage: boolean;
}) => {
  const t = useT();
  const [decide, { isLoading, error, data }] = useDecideCardMutation();
  const [words, setWords] = useState<Record<string, string>>({});
  const isOpen = card.state === "open";
  const run = (isYes: boolean) =>
    void decide({ submitId, runId, cardId: card.id, isYes, words });
  return (
    <li className="rounded-lg border border-gray-200 bg-white p-3 text-sm">
      <p className="break-words font-medium text-gray-900">{card.words}</p>
      {card.why && (
        <p className="mt-0.5 break-words text-gray-600">{card.why}</p>
      )}
      <div className="mt-2 space-y-2">
        {card.lines.map(({ label, value, field, isLong, max }, index) =>
          field && isOpen && mayManage ? (
            <TextField
              key={index}
              label={label}
              rows={isLong ? 4 : undefined}
              maxLength={max}
              value={words[field] ?? value}
              onChange={(text) =>
                setWords((current) => ({ ...current, [field]: text }))
              }
            />
          ) : (
            value && (
              <p key={index} className="whitespace-pre-line break-words">
                <span className="text-gray-600">{label}: </span>
                <span className="text-gray-900">{value}</span>
              </p>
            )
          )
        )}
      </div>
      {isOpen ? (
        mayManage && (
          <div className="mt-3 flex flex-wrap gap-2">
            <ActionButton isBusy={isLoading} onClick={() => run(true)}>
              {t("Ausführen")}
            </ActionButton>
            <ActionButton
              variant="quiet"
              disabled={isLoading}
              onClick={() => run(false)}
            >
              {t("Ablehnen")}
            </ActionButton>
          </div>
        )
      ) : (
        <p
          className={`mt-2 break-words ${card.state === "failed" ? "text-red-700" : "text-gray-700"}`}
        >
          {[t(CARD_STATES[card.state]), card.state === "failed" && t(card.text)]
            .filter(Boolean)
            .join(": ")}
        </p>
      )}
      <ProblemText className="mt-2">
        {error
          ? t(answerText(error))
          : data && !data.data.result.ok && t(data.data.result.text)}
      </ProblemText>
    </li>
  );
};

const Step = ({
  step,
  run,
  mayUndo,
}: {
  step: StepView;
  run: ProcessRunView;
  mayUndo: boolean;
}) => {
  const t = useT();
  const time = useTime();
  const dollars = useDollars();
  const [undo, { isLoading, error }] = useUndoDeedMutation();
  const { submitId } = run;
  return (
    <li className="flex items-start gap-2.5 text-sm">
      <BlockIcon kind={step.kind} />
      <div className="min-w-0 flex-1">
        <p className="break-words text-gray-900">{step.words}</p>
        <p
          className={`break-words ${step.state === "failed" ? "text-red-700" : "text-gray-600"}`}
        >
          {[
            time(step.at),
            t(STEP_STATES[step.state]),
            ...(step.cost ? [t(`ungefähr ${dollars(step.cost)} Dollar`)] : []),
          ].join(" · ")}
        </p>
        {/* One deed often says the same as the whole step. */}
        {step.text && !step.deeds.some(({ text }) => text === step.text) && (
          <p className="whitespace-pre-line break-words text-gray-700">
            {t(step.text)}
          </p>
        )}
        {step.deeds.length > 0 && (
          <ul className="mt-1 space-y-1.5 border-l-2 border-gray-200 pl-2.5">
            {step.deeds.map((deed) => (
              <li key={deed.key}>
                <p
                  className={`whitespace-pre-line break-words text-gray-900 ${deed.isUndone ? "line-through" : ""}`}
                >
                  {t(deed.text)}
                </p>
                {deed.why && (
                  <p className="break-words text-gray-600">{deed.why}</p>
                )}
                {deed.isUndone && (
                  <p className="text-gray-600">{t("Zurückgenommen")}</p>
                )}
                {deed.mayUndo && mayUndo && submitId && (
                  <AskFirst
                    className={buttonClasses("flush")}
                    disabled={isLoading}
                    question={t("Das wieder zurücknehmen?")}
                    yes={t("Ja, zurücknehmen")}
                    onYes={() =>
                      undo({
                        submitId,
                        runId: run._id,
                        blockId: step.blockId,
                        key: deed.key,
                      })
                    }
                  >
                    {t("Zurücknehmen")}
                  </AskFirst>
                )}
              </li>
            ))}
          </ul>
        )}
        <ProblemText>{error && t(answerText(error))}</ProblemText>
      </div>
    </li>
  );
};

/** One „Ablauf“ on its way: where it stands, what to do, what it has done. */
export const RunCard = ({
  run,
  mayManage,
  isWanted = false,
  showsProject = false,
}: {
  run: ProcessRunView;
  mayManage: boolean;
  /** Somebody was sent here because of this one. */
  isWanted?: boolean;
  /** In the log, where runs of many projects stand. */
  showsProject?: boolean;
}) => {
  const t = useT();
  const time = useTime();
  const dollars = useDollars();
  const [change, { isLoading, error }] = useChangeRunMutation();
  const [isShown, setIsShown] = useState(isWanted);
  const element = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (isWanted) element.current?.scrollIntoView({ block: "center" });
  }, [isWanted]);
  const { submitId, state, buttons } = run;
  const does = (deed: RunDeed) => change({ submitId, runId: run._id, deed });
  const open = run.cards.filter((card) => card.state === "open");
  const decided = run.cards.filter((card) => card.state !== "open");
  const isNeeded = needsSomebody(run);
  return (
    <li ref={element} className="scroll-mt-24 py-3">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 break-words font-medium text-gray-900">
          {run.name}
        </p>
        <StatusBadge tone={isNeeded ? "warning" : RUN_TONES[state]}>
          {t(
            isNeeded && state === "waiting" ? "Braucht Sie" : RUN_STATES[state]
          )}
        </StatusBadge>
      </div>
      {showsProject && submitId && (
        <Link
          href={`/dashboard/submits/${submitId}?ablauf=${run._id}`}
          className={`inline-flex min-h-[44px] items-center break-words text-sm ${linkClasses}`}
        >
          {run.project}
        </Link>
      )}
      <p className="mt-0.5 whitespace-pre-line break-words text-sm text-gray-700">
        {runSentence(run, new Date(), t)}
      </p>
      {open.length > 0 && submitId && (
        <ul className="mt-3 space-y-2">
          {open.map((card) => (
            <Proposal
              key={card.id}
              submitId={submitId}
              runId={run._id}
              card={card}
              mayManage={mayManage}
            />
          ))}
        </ul>
      )}
      {mayManage && buttons.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {buttons.includes("answer") && (
            <>
              <ActionButton isBusy={isLoading} onClick={() => does("yes")}>
                {t("Ja")}
              </ActionButton>
              <AskFirst
                className={buttonClasses("secondary")}
                disabled={isLoading}
                question={t("Der Ablauf geht dann nicht weiter. Nein sagen?")}
                yes={t("Nein")}
                onYes={() => does("no")}
              >
                {t("Nein")}
              </AskFirst>
            </>
          )}
          {(["retry", "resume", "go", "skip", "pause"] as const)
            .filter((button) => buttons.includes(button))
            .map((button) => (
              <ActionButton
                key={button}
                variant={
                  button === "retry" || button === "resume"
                    ? "secondary"
                    : "quiet"
                }
                disabled={isLoading}
                onClick={() => void does(BUTTONS[button].deed)}
              >
                {t(BUTTONS[button].text)}
              </ActionButton>
            ))}
          {buttons.includes("stop") && (
            <AskFirst
              className={buttonClasses("quiet", "!text-red-700")}
              disabled={isLoading}
              question={t("Was schon geschehen ist, bleibt. Abbrechen?")}
              yes={t("Ja, abbrechen")}
              onYes={() => does("stop")}
            >
              {t("Abbrechen", "Ablauf")}
            </AskFirst>
          )}
        </div>
      )}
      <ProblemText>{error && t(answerText(error))}</ProblemText>
      <button
        type="button"
        aria-expanded={isShown}
        onClick={() => setIsShown(!isShown)}
        className={`flex min-h-[44px] items-center gap-1 rounded text-sm text-gray-600 ${focusRing}`}
      >
        {t("Was bisher geschah")}
        <ChevronDown
          className={`h-4 w-4 ${isShown ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>
      {isShown && (
        <div className="space-y-3">
          <p className="text-sm text-gray-600">
            {[
              t(
                run.isByHand
                  ? `Von Hand gestartet, ${time(run.startedAt)}`
                  : `Begonnen ${time(run.startedAt)}`
              ),
              ...(run.cost
                ? [t(`zusammen ungefähr ${dollars(run.cost)} Dollar`)]
                : []),
            ].join(" · ")}
          </p>
          <ol className="space-y-3">
            {run.steps.map((step) => (
              <Step
                key={step.blockId}
                step={step}
                run={run}
                mayUndo={mayManage}
              />
            ))}
          </ol>
          {decided.length > 0 && submitId && (
            <ul className="space-y-2">
              {decided.map((card) => (
                <Proposal
                  key={card.id}
                  submitId={submitId}
                  runId={run._id}
                  card={card}
                  mayManage={false}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
};

export default RunCard;
