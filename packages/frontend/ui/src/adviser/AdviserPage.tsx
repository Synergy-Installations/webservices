"use client";

import {
  Link,
  useRouter,
} from "@com.synergy/frontend-shared-internationalization/routing";
import { ArrowLeft, ArrowRight, RotateCcw } from "lucide-react";
import { useLocale, useMessages } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import type { FundingInfo } from "@com.synergy/frontend-backend-dashboard/adviser/funding";
import {
  type QuestionKey,
  questionOf,
} from "@com.synergy/frontend-backend-dashboard/adviser/questions";
import type { AdviserRates } from "@com.synergy/frontend-backend-dashboard/adviser/result";
import type { OpenGoals } from "@com.synergy/frontend-backend-dashboard/adviser/topics";
import {
  type ContactFormValue,
  ContactStep,
  EMPTY_CONTACT,
} from "../pvConfigurator/ContactStep";
import {
  Notice,
  primaryButton,
  secondaryButton,
} from "../pvConfigurator/fields";
import { questionnaireWith } from "../pvConfigurator/questionnaire";
import { PathStep, QuestionStep, StartStep, Why } from "./QuestionSteps";
import { ResultStep } from "./ResultStep";
import {
  type AdviserState,
  type AdviserStep,
  caseOf,
  firstOpenStep,
  isAnswered,
  NEW_STATE,
  stepAfter,
  stepBefore,
  stepsOf,
  withAnswer,
  withTopic,
} from "./state";
import { ADVISER_TEXTS, useAdviserFormats, useAdviserTexts } from "./texts";
import { forgetStoredState, useStoredState } from "./useStoredState";

const barButton =
  "inline-flex min-h-11 items-center gap-2 rounded text-sm font-semibold text-white/80 hover:text-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-synergy-light-blue/60";

const isQuestion = (step: AdviserStep): step is QuestionKey =>
  !["start", "path", "result", "contact"].includes(step);

/** „Meine Eingaben löschen“ with one question in between. */
const Restart = ({ onRestart }: { onRestart: () => void }) => {
  const t = useAdviserTexts();
  const [asks, setAsks] = useState(false);
  if (!asks) {
    return (
      <button type="button" className={barButton} onClick={() => setAsks(true)}>
        <RotateCcw aria-hidden="true" className="h-4 w-4 shrink-0" />
        {t("nav.restart")}
      </button>
    );
  }
  return (
    <span role="alert" className="flex flex-wrap items-center gap-x-4 text-sm">
      {t("nav.restartAsk")}
      <button
        type="button"
        className={`${barButton} underline`}
        onClick={() => {
          setAsks(false);
          onRestart();
        }}
      >
        {t("nav.restartYes")}
      </button>
      <button
        type="button"
        autoFocus
        className={`${barButton} underline`}
        onClick={() => setAsks(false)}
      >
        {t("nav.restartNo")}
      </button>
    </span>
  );
};

/** The Berater: a few questions, an honest range, then the Anfrage. */
export const AdviserPage = ({
  open,
  rates,
  funding,
}: {
  /** What is switched on. */
  open: OpenGoals;
  rates: AdviserRates;
  /** Released funding that has not expired; empty if switched off. */
  funding: FundingInfo[];
}) => {
  const t = useAdviserTexts();
  const f = useAdviserFormats();
  const locale = useLocale();
  const messages = useMessages() as Record<string, any>;
  const router = useRouter();
  const titleId = useId();
  const frame = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [state, change] = useStoredState(open);
  /** Personal data is not stored in the browser. */
  const [contact, setContact] = useState(EMPTY_CONTACT);
  const [problem, setProblem] = useState<string | null>(null);
  /** „Ändern“ in the result: one answer, then back to the result. */
  const [returns, setReturns] = useState(false);

  const { step, details } = state;
  const finished = caseOf(state);
  const steps = stepsOf(state, open);
  const number = step === "contact" ? steps.length : steps.indexOf(step) + 1;

  // A new step starts at its top, and screen readers hear its title.
  const before = useRef(step);
  useEffect(() => {
    if (before.current === step) return;
    before.current = step;
    frame.current?.scrollIntoView({ block: "start" });
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  const edit = (changes: Partial<AdviserState>): void => {
    setProblem(null);
    change((latest) => ({ ...latest, ...changes }));
  };

  const problemOf = (): string | null => {
    if (step === "start") {
      return state.topic && state.building ? null : t("start.missing");
    }
    if (step === "path") return state.goal ? null : t("path.missing");
    if (!isQuestion(step) || isAnswered(state, step)) return null;
    const question = questionOf(step);
    if (question.kind !== "number" || state.answers[step] === undefined) {
      return t("questions.missing");
    }
    const write = (value: number) =>
      question.plain ? String(value) : f.number(value, 1);
    return t("questions.outside", {
      min: write(question.min),
      max: write(question.max),
    });
  };

  const next = (): void => {
    const missing = problemOf();
    setProblem(missing);
    if (missing) return;
    const target = returns
      ? firstOpenStep(state, open)
      : stepAfter(state, open);
    if (target === "result") setReturns(false);
    edit({ step: target });
  };

  const send = async ({
    consent,
    extraNote,
    ...sender
  }: ContactFormValue): Promise<void> => {
    const response = await fetch("/api/energieberater/anfrage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        case: finished,
        contact: sender,
        consent,
        extraNote,
        locale,
        data: questionnaireWith(
          messages.LandingPage.ContactUs.Funnel.questions,
          null,
          sender
        ),
      }),
    });
    if (!response.ok) throw new Error(String(response.status));
    forgetStoredState();
    router.push("/danke");
  };

  const toPv = state.goal === "pv";
  const why =
    step === "path"
      ? t(`path.${state.topic}.why`)
      : isQuestion(step)
        ? t(`questions.${step}.why`)
        : null;
  const title = isQuestion(step)
    ? t(`questions.${step}.title`)
    : step === "path"
      ? t(`path.${state.topic}.title`)
      : t(`${step}.title`);

  return (
    <div
      ref={frame}
      role="group"
      aria-labelledby={titleId}
      className="mx-auto max-w-3xl scroll-mt-24 rounded-3xl border-2 border-synergy-light-blue bg-white shadow-xl md:scroll-mt-28"
    >
      <div className="rounded-t-[1.35rem] bg-synergy-dark-grey px-4 pb-1 pt-4 text-white sm:px-8">
        <p className="text-sm font-semibold text-white/75">
          {t("nav.progress", { step: number, count: steps.length })}
        </p>
        <div
          aria-hidden="true"
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/25"
        >
          <div
            className="h-full rounded-full bg-synergy-light-blue transition-[width] motion-reduce:transition-none"
            style={{ width: `${(number / steps.length) * 100}%` }}
          />
        </div>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-6">
          <Restart
            onRestart={() => {
              forgetStoredState();
              setContact(EMPTY_CONTACT);
              setReturns(false);
              edit({ ...NEW_STATE, details });
            }}
          />
          <div
            role="group"
            aria-label={t("nav.display")}
            className="flex gap-4"
          >
            {[false, true].map((value) => (
              <button
                key={String(value)}
                type="button"
                aria-pressed={details === value}
                onClick={() =>
                  change((latest) => ({ ...latest, details: value }))
                }
                className={`${barButton} aria-pressed:font-black aria-pressed:text-white aria-pressed:underline aria-pressed:decoration-synergy-light-blue aria-pressed:decoration-2 aria-pressed:underline-offset-8`}
              >
                {t(value ? "nav.details" : "nav.short")}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="relative p-4 sm:p-8">
        <h2
          ref={heading}
          id={titleId}
          tabIndex={-1}
          className="text-2xl font-black text-synergy-dark-grey focus:outline-none md:text-3xl"
        >
          {title}
        </h2>
        {why && <Why key={step} text={why} open={details} />}
        {step === "contact" && (
          <p className="mt-2 max-w-2xl text-synergy-dark-grey">
            {t("contact.intro")}
          </p>
        )}

        {step === "start" && (
          <StartStep
            state={state}
            open={open}
            onTopic={(topic) => {
              setProblem(null);
              change((latest) => withTopic(latest, topic, open));
            }}
            onBuilding={(building) => edit({ building })}
          />
        )}
        {step === "path" && (
          <PathStep
            state={state}
            open={open}
            labelledBy={titleId}
            onGoal={(goal) => edit({ goal })}
          />
        )}
        {isQuestion(step) && (
          <form
            noValidate
            onSubmit={(event) => {
              // Enter in the field goes on, like the button below.
              event.preventDefault();
              next();
            }}
          >
            <QuestionStep
              key={step}
              name={step}
              answers={state.answers}
              labelledBy={titleId}
              onAnswer={(answer) => {
                setProblem(null);
                change((latest) => withAnswer(latest, step, answer));
              }}
            />
          </form>
        )}
        {step === "result" && finished && (
          <ResultStep
            finished={finished}
            rates={rates}
            funding={funding}
            details={details}
            onChangeAnswer={(target) => {
              setReturns(true);
              edit({ step: target });
            }}
          />
        )}
        {step === "contact" && (
          <ContactStep
            value={contact}
            onChange={setContact}
            onSend={send}
            texts={ADVISER_TEXTS}
          />
        )}

        {problem && (
          <div className="mt-6">
            <Notice>{problem}</Notice>
          </div>
        )}
        <div className="mt-8 flex flex-wrap justify-between gap-3 border-t-2 border-synergy-light-grey pt-6">
          {step === "start" ? (
            <span />
          ) : (
            <button
              type="button"
              className={secondaryButton}
              onClick={() => edit({ step: stepBefore(state, open) })}
            >
              <ArrowLeft aria-hidden="true" className="h-5 w-5" />
              {t("nav.back")}
            </button>
          )}
          {toPv && (step === "start" || step === "path") ? (
            <Link href="/pv-konfigurator" className={primaryButton}>
              {t("nav.toPv")}
              <ArrowRight aria-hidden="true" className="h-5 w-5" />
            </Link>
          ) : step === "result" ? (
            <button
              type="button"
              className={primaryButton}
              onClick={() => edit({ step: "contact" })}
            >
              {t("result.toContact")}
            </button>
          ) : (
            step !== "contact" &&
            !(step === "path" && state.goal === "contact") && (
              <button type="button" className={primaryButton} onClick={next}>
                {t("nav.next")}
                <ArrowRight aria-hidden="true" className="h-5 w-5" />
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
};

export default AdviserPage;
