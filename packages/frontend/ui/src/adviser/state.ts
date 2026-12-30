/**
 * Where a visitor is in the Berater and what was answered — pure, so it can
 * be tested without React. Going back or changing the topic never deletes an
 * answer; only „Meine Eingaben löschen“ does.
 */
import {
  type AdviserAnswer,
  type AdviserAnswers,
  type AdviserCase,
  fuelOf,
  nextQuestion,
  parseAdviserCase,
  parseAnswer,
  parseAnswers,
  QUESTION_KEYS,
  type QuestionKey,
  questionsFor,
} from "@com.synergy/frontend-backend-dashboard/adviser/questions";
import {
  ADVISER_BUILDINGS,
  type AdviserBuilding,
  type AdviserGoal,
  type AdviserProduct,
  type AdviserTopic,
  goalsOf,
  isAdviserProduct,
  type OpenGoals,
  openTopics,
} from "@com.synergy/frontend-backend-dashboard/adviser/topics";

export type AdviserStep = "start" | "path" | QuestionKey | "result" | "contact";

export interface AdviserState {
  topic: AdviserTopic | null;
  building: AdviserBuilding | null;
  /** Where the topic leads; chosen in the step „path“ if there are several. */
  goal: AdviserGoal | null;
  answers: AdviserAnswers;
  step: AdviserStep;
  /** „Alle Details“ instead of „Kurz“; only changes what is shown. */
  details: boolean;
}

export const NEW_STATE: AdviserState = {
  topic: null,
  building: null,
  goal: null,
  answers: {},
  step: "start",
  details: false,
};

/** Open topics ask once more, unless there is only one way to go on. */
export const asksForPath = (
  topic: AdviserTopic | null,
  open: OpenGoals
): boolean =>
  topic === "unsure" || (topic !== null && goalsOf(topic, open).length > 1);

export const productOf = ({ goal }: AdviserState): AdviserProduct | null =>
  isAdviserProduct(goal) ? goal : null;

/** All steps of this case in their order, without the contact form. */
export function stepsOf(state: AdviserState, open: OpenGoals): AdviserStep[] {
  const product = productOf(state);
  return [
    "start",
    ...(asksForPath(state.topic, open) ? (["path"] as const) : []),
    ...(product && state.building
      ? questionsFor(product, state.building, state.answers)
      : []),
    "result",
  ];
}

/** Is there a valid answer to this question? */
export const isAnswered = (
  { answers }: Pick<AdviserState, "answers">,
  key: QuestionKey
): boolean =>
  answers[key] !== undefined && parseAnswer(key, answers[key]) !== null;

/** The first step that is not finished; "result" once all are. */
export function firstOpenStep(
  state: AdviserState,
  open: OpenGoals
): AdviserStep {
  const { topic, building, answers } = state;
  if (!topic || !building || !openTopics(open).includes(topic)) return "start";
  const product = productOf(state);
  if (!product || !goalsOf(topic, open).includes(product)) {
    return asksForPath(topic, open) ? "path" : "start";
  }
  return nextQuestion(product, building, parseAnswers(answers)) ?? "result";
}

/** The step after this one; stays at a step that is not finished. */
export function stepAfter(
  state: AdviserState,
  open: OpenGoals,
  step: AdviserStep = state.step
): AdviserStep {
  const steps = stepsOf(state, open);
  const next = steps[steps.indexOf(step) + 1] ?? "result";
  const gap = firstOpenStep(state, open);
  return steps.indexOf(gap) < steps.indexOf(next) ? gap : next;
}

export function stepBefore(state: AdviserState, open: OpenGoals): AdviserStep {
  if (state.step === "contact") return "result";
  const steps = stepsOf(state, open);
  return steps[Math.max(0, steps.indexOf(state.step) - 1)];
}

/** The topic with its goal, if there is only one. */
export const withTopic = (
  state: AdviserState,
  topic: AdviserTopic,
  open: OpenGoals
): AdviserState => {
  if (topic === state.topic) return state;
  const [goal] = goalsOf(topic, open);
  return {
    ...state,
    topic,
    goal: asksForPath(topic, open) ? null : (goal ?? null),
  };
};

/**
 * The state with one more answer. The yearly use is in the unit of the fuel,
 * so 20,000 kWh of gas must not turn into 20,000 litres of oil.
 */
export function withAnswer(
  state: AdviserState,
  key: QuestionKey,
  answer: AdviserAnswer | undefined
): AdviserState {
  const answers = { ...state.answers, [key]: answer };
  if (fuelOf(answers) !== fuelOf(state.answers)) delete answers.fuelUse;
  return { ...state, answers };
}

/** The finished case, null while something is missing. */
export const caseOf = (state: AdviserState): AdviserCase | null =>
  parseAdviserCase({
    version: 1,
    topic: state.topic,
    building: state.building,
    product: productOf(state),
    answers: state.answers,
  });

/** What was stored before a reload, as far as it still fits. */
export function parseState(input: unknown, open: OpenGoals): AdviserState {
  if (typeof input !== "object" || input === null) return NEW_STATE;
  const raw = input as Record<string, unknown>;
  const topic = openTopics(open).find((entry) => entry === raw.topic) ?? null;
  const state: AdviserState = {
    topic,
    building: ADVISER_BUILDINGS.find((entry) => entry === raw.building) ?? null,
    goal:
      (topic && goalsOf(topic, open).find((entry) => entry === raw.goal)) ??
      null,
    answers: parseAnswers(raw.answers),
    step: "start",
    details: raw.details === true,
  };
  const known: readonly unknown[] = ["path", ...QUESTION_KEYS, "result"];
  const wanted = (
    raw.step === "contact" ? "result" : known.includes(raw.step) && raw.step
  ) as AdviserStep | false;
  const steps = stepsOf(state, open);
  const gap = firstOpenStep(state, open);
  const at = wanted ? steps.indexOf(wanted) : 0;
  return {
    ...state,
    step: at < 0 || at > steps.indexOf(gap) ? gap : steps[at],
  };
}
