"use client";

import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { CircleHelp } from "lucide-react";
import { type ReactNode, useId } from "react";
import {
  type AdviserAnswer,
  type AdviserAnswers,
  fuelOf,
  type QuestionKey,
  questionOf,
  UNSURE,
} from "@com.synergy/frontend-backend-dashboard/adviser/questions";
import { unitOf } from "@com.synergy/frontend-backend-dashboard/adviser/summary";
import {
  ADVISER_BUILDINGS,
  type AdviserGoal,
  goalsOf,
  type OpenGoals,
  openTopics,
} from "@com.synergy/frontend-backend-dashboard/adviser/topics";
import {
  checkboxClass,
  ChoiceCards,
  ChoicePills,
  NumberField,
  Question,
  secondaryButton,
} from "../pvConfigurator/fields";
import type { AdviserState } from "./state";
import { useAdviserTexts } from "./texts";

/** One answer below the other: easy to read and to hit on a phone. */
const LIST = "grid-cols-[minmax(0,1fr)]";

/** „Warum fragen wir das?“: open in „Alle Details“, else on demand. */
export const Why = ({ text, open }: { text: string; open: boolean }) => {
  const t = useAdviserTexts();
  if (open) {
    return (
      <p className="mt-2 max-w-2xl text-synergy-dark-grey">
        <span className="font-bold">{t("why")}</span> {text}
      </p>
    );
  }
  return (
    <details className="mt-2 max-w-2xl text-synergy-dark-grey">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded py-1 text-sm font-bold underline decoration-synergy-light-blue decoration-2 underline-offset-4 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-synergy-light-blue/40 [&::-webkit-details-marker]:hidden">
        <CircleHelp aria-hidden="true" className="h-4 w-4 shrink-0" />
        {t("why")}
      </summary>
      <p className="mt-1">{text}</p>
    </details>
  );
};

/** „Was beschäftigt Sie?“ and the building: all we need to begin. */
export const StartStep = ({
  state,
  open,
  onTopic,
  onBuilding,
}: {
  state: AdviserState;
  open: OpenGoals;
  onTopic: (topic: NonNullable<AdviserState["topic"]>) => void;
  onBuilding: (building: NonNullable<AdviserState["building"]>) => void;
}) => {
  const t = useAdviserTexts();
  return (
    <>
      <div role="group" aria-label={t("start.topic")} className="mt-6">
        <ChoiceCards
          choices={openTopics(open).map((topic) => ({
            value: topic,
            title: t(`topics.${topic}.title`),
            text: t(`topics.${topic}.text`),
          }))}
          value={state.topic}
          onChange={onTopic}
          className="grid-cols-[minmax(0,1fr)] sm:grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-cols-[repeat(3,minmax(0,1fr))]"
        />
      </div>
      {state.topic !== "power" && (
        <Question title={t("start.buildingQuestion")}>
          <ChoicePills
            label={t("start.buildingQuestion")}
            choices={ADVISER_BUILDINGS.map((building) => ({
              value: building,
              title: t(`buildings.${building}`),
            }))}
            value={state.building}
            onChange={onBuilding}
          />
        </Question>
      )}
    </>
  );
};

/** Open topics ask once more what it is about. */
export const PathStep = ({
  state,
  open,
  labelledBy,
  onGoal,
}: {
  state: AdviserState;
  open: OpenGoals;
  labelledBy: string;
  onGoal: (goal: AdviserGoal) => void;
}) => {
  const t = useAdviserTexts();
  const { topic } = state;
  if (topic !== "costs" && topic !== "unsure") return null;
  const choices: { value: AdviserGoal; title: string; text?: string }[] =
    goalsOf(topic, open).map((goal) => ({
      value: goal,
      title: t(`goals.${topic}.${goal}.title`),
      text: t(`goals.${topic}.${goal}.text`),
    }));
  if (topic === "unsure")
    choices.push({ value: "contact", title: t("unsure") });
  return (
    <div role="group" aria-labelledby={labelledBy} className="mt-6">
      <ChoiceCards
        choices={choices}
        value={state.goal}
        onChange={onGoal}
        className={LIST}
      />
      {state.goal === "contact" && (
        <div
          role="status"
          className="mt-6 rounded-2xl bg-synergy-light-blue/10 p-5 text-synergy-dark-grey"
        >
          <p className="text-lg font-black">{t("contactInstead.title")}</p>
          <p className="mt-1">{t("contactInstead.text")}</p>
          <Link href="/kontakt" className={`${secondaryButton} mt-4`}>
            {t("contactInstead.link")}
          </Link>
        </div>
      )}
    </div>
  );
};

const CheckLine = ({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) => (
  <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border-2 border-synergy-light-grey bg-white px-4 py-3 font-bold text-synergy-dark-grey hover:border-synergy-light-blue/60 has-[:checked]:border-synergy-light-blue has-[:checked]:bg-synergy-light-blue/10">
    <input
      type="checkbox"
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
      className={`${checkboxClass} h-5 w-5`}
    />
    <span className="min-w-0">{children}</span>
  </label>
);

/** One question with its answers and „Weiß ich nicht“. */
export const QuestionStep = ({
  name,
  answers,
  labelledBy,
  onAnswer,
}: {
  name: QuestionKey;
  answers: AdviserAnswers;
  labelledBy: string;
  onAnswer: (answer: AdviserAnswer | undefined) => void;
}) => {
  const t = useAdviserTexts();
  const id = useId();
  const question = questionOf(name);
  const answer = answers[name];
  const unsure = answer === UNSURE;
  const optionText = (option: string) =>
    t(`questions.${name}.options.${option}`);

  if (question.kind === "choice") {
    return (
      <div role="group" aria-labelledby={labelledBy} className="mt-6">
        <ChoiceCards
          choices={[
            ...question.options.map((option) => ({
              value: option,
              title: optionText(option),
            })),
            { value: UNSURE, title: t("unsure") },
          ]}
          value={typeof answer === "string" ? answer : null}
          onChange={onAnswer}
          className={LIST}
        />
      </div>
    );
  }

  if (question.kind === "several") {
    const chosen = Array.isArray(answer) ? answer : [];
    return (
      <div role="group" aria-labelledby={labelledBy} className="mt-6 space-y-3">
        {question.options.map((option) => (
          <CheckLine
            key={option}
            checked={chosen.includes(option)}
            onChange={(checked) =>
              onAnswer(
                checked
                  ? [...chosen, option]
                  : chosen.length > 1
                    ? chosen.filter((entry) => entry !== option)
                    : undefined
              )
            }
          >
            {optionText(option)}
          </CheckLine>
        ))}
        <CheckLine
          checked={Array.isArray(answer) && !answer.length}
          onChange={(checked) => onAnswer(checked ? [] : undefined)}
        >
          {t("questions.nothing")}
        </CheckLine>
        <CheckLine
          checked={unsure}
          onChange={(checked) => onAnswer(checked ? UNSURE : undefined)}
        >
          {t("unsure")}
        </CheckLine>
      </div>
    );
  }

  const unit = unitOf(name, answers);
  return (
    <div className="mt-6 max-w-md space-y-3">
      <NumberField
        key={id}
        label={t(`questions.${name}.title`)}
        labelHidden
        hint={t(
          name === "fuelUse"
            ? `questions.fuelUse.hint.${fuelOf(answers) ?? "gas"}`
            : `questions.${name}.hint`
        )}
        unit={unit ? t(`units.${unit}`) : undefined}
        wideUnit={unit?.endsWith("Year")}
        plain={question.plain}
        value={typeof answer === "number" ? answer : null}
        onChange={(value) => onAnswer(value ?? undefined)}
        max={question.max}
        digits={question.digits}
      />
      <CheckLine
        checked={unsure}
        onChange={(checked) => onAnswer(checked ? UNSURE : undefined)}
      >
        {t("unsure")}
      </CheckLine>
    </div>
  );
};
