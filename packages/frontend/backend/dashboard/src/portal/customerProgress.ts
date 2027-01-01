/**
 * „Neue Projektseite für Kunden“: how far each service is, with the days,
 * and what happened lately. A list of what a customer may know, not of what
 * is left out: names of steps, tasks, notes and people never get here. Pure.
 */
import { formatDay, todayInVienna } from "../platform/inputs";
import { STEP_PHASES } from "../templates/stepTexts";
import type { CustomerView } from "./customerView";

export type StageState = "done" | "now" | "next";

export interface ProgressStage {
  /** „Planung“ */
  name: string;
  state: StageState;
  /** Done: when it was over. Now: since when. Next: when, if it is fixed. */
  day: string | null;
}

export interface ProgressLine {
  /** Name of the service; "" if the project has none or only one. */
  service: string;
  stages: ProgressStage[];
}

export interface ProgressNews {
  day: string;
  text: string;
  /** Below the project; null: there is nothing to open. */
  path: string | null;
}

export interface CustomerProgress extends Omit<CustomerView, "state" | "next"> {
  lines: ProgressLine[];
  /** What happens right now, in a sentence. */
  now: string;
  /** What the whole project is about. */
  services: string[];
  isDone: boolean;
  news?: ProgressNews[];
  /** The customer chooses what they hear about. */
  hasUpdates: boolean;
}

export interface ProgressFacts {
  /** In the order of the work. */
  steps: readonly {
    id: string;
    phase: number | null;
    services: readonly string[];
  }[];
  currentStepId: string | null;
  isDone: boolean;
  services: readonly { key: string; name: string }[];
  /** When the project came in. */
  createdDay: string;
  /** When it came to another step, the oldest first. */
  moves: readonly { day: string; stepId: string | null }[];
  /** First day of the next appointment. */
  montageDay: string | null;
}

const MONTAGE = 3;

/** The part of the work a step is in; a step of its own belongs to the one before. */
function phaseAt(steps: ProgressFacts["steps"], stepId: string | null): number {
  const at = steps.findIndex(({ id }) => id === stepId);
  for (let index = at; index >= 0; index--) {
    const { phase } = steps[index];
    if (phase !== null) return phase;
  }
  return 0;
}

/**
 * When each part of the work began and ended. Somebody may click back and
 * forth: the last time it was entered from before counts.
 */
function phaseDays({ steps, createdDay, moves }: ProgressFacts) {
  const begun: (string | null)[] = STEP_PHASES.map(() => null);
  begun[0] = createdDay;
  let current = 0;
  for (const { day, stepId } of moves) {
    if (!stepId || !steps.some(({ id }) => id === stepId)) continue;
    const phase = phaseAt(steps, stepId);
    if (phase > current) {
      for (let p = current + 1; p <= phase; p++) begun[p] = day;
    } else if (phase < current) {
      for (let p = phase + 1; p < begun.length; p++) begun[p] = null;
    }
    current = phase;
  }
  return begun;
}

export function progressLines(facts: ProgressFacts): ProgressLine[] {
  const { steps, currentStepId, isDone, services, montageDay } = facts;
  const at = steps.findIndex(({ id }) => id === currentStepId);
  const phases = steps.map(({ id }) => phaseAt(steps, id));
  const phase = phaseAt(steps, currentStepId);
  const begun = phaseDays(facts);
  const lastMove = facts.moves[facts.moves.length - 1]?.day ?? null;

  const stageOf = (index: number, own: readonly number[]): StageState => {
    if (isDone) return "done";
    // Somebody looks at what came in.
    if (at < 0) return index === 0 ? "now" : "next";
    if (!own.length) {
      return index < phase ? "done" : index === phase ? "now" : "next";
    }
    if (own.every((step) => step < at)) return "done";
    return own.every((step) => step > at) ? "next" : "now";
  };
  const lineOf = (service: string, key: string | null): ProgressLine => ({
    service,
    stages: STEP_PHASES.map((name, index) => {
      const own = steps.flatMap((step, position) =>
        phases[position] === index &&
        (key === null || !step.services.length || step.services.includes(key))
          ? [position]
          : []
      );
      const state = stageOf(index, own);
      return {
        name,
        state,
        day:
          state === "done"
            ? (begun[index + 1] ?? (isDone ? lastMove : null))
            : state === "now"
              ? begun[index]
              : index === MONTAGE
                ? montageDay
                : null,
      };
    }),
  });
  return services.length > 1
    ? services.map(({ key, name }) => lineOf(name, key))
    : [lineOf("", null)];
}

export interface NewsFacts {
  createdAt: Date | string;
  /** Parts of the work the project came to, with the day. */
  phases: readonly { at: Date | string; phase: number }[];
  offers: readonly {
    number: string | null;
    sentAt: Date | string | null;
    answer: { accepted: boolean; at: Date | string } | null;
  }[];
  appointment: {
    createdAt: Date | string;
    from: string;
    isReserved: boolean;
  } | null;
  /** Of folders the customer may open, and not put there by themselves. */
  files: readonly { at: Date | string; folderId: string; folder: string }[];
  /** What the customer handed over. */
  requests: readonly {
    title: string;
    answeredAt: Date | string | null;
    acceptedAt: Date | string | null;
  }[];
}

export const NEWS_LIMIT = 12;

const dayOf = (at: Date | string): string => todayInVienna(new Date(at));

/** The newest first. */
export function newsFrom(facts: NewsFacts): ProgressNews[] {
  const found: { at: number; news: ProgressNews }[] = [];
  const add = (
    at: Date | string | null,
    text: string,
    path: string | null = null
  ) => {
    if (!at) return;
    found.push({
      at: new Date(at).getTime(),
      news: { day: dayOf(at), text, path },
    });
  };

  add(facts.createdAt, "Ihre Anfrage ist bei uns eingegangen.");
  for (const { at, phase } of facts.phases) {
    if (STEP_PHASES[phase]) {
      add(at, `Ihr Projekt ist jetzt bei „${STEP_PHASES[phase]}“.`);
    }
  }
  for (const { number, sentAt, answer } of facts.offers) {
    // Without one it was never released.
    if (!number) continue;
    add(sentAt, `Das Angebot ${number} ist da.`, "angebot");
    if (answer) {
      add(
        answer.at,
        answer.accepted
          ? `Das Angebot ${number} ist angenommen.`
          : `Das Angebot ${number} ist abgelehnt.`,
        "angebot"
      );
    }
  }
  if (facts.appointment) {
    const { createdAt, from, isReserved } = facts.appointment;
    add(
      createdAt,
      isReserved
        ? `Der Termin am ${formatDay(from)} ist für Sie vorgemerkt.`
        : `Ihr Termin steht fest: ${formatDay(from)}.`
    );
  }
  // Ten photos of one afternoon are one piece of news.
  const folders = new Map<string, { at: Date | string; folder: string }>();
  for (const { at, folderId, folder } of facts.files) {
    const key = `${folderId}:${dayOf(at)}`;
    const known = folders.get(key);
    if (!known || new Date(known.at) < new Date(at)) {
      folders.set(key, { at, folder });
    }
  }
  folders.forEach(({ at, folder }, key) =>
    add(
      at,
      `Neue Dateien in „${folder}“.`,
      `vaults/${key.split(":")[0]}/assets`
    )
  );
  for (const { title, answeredAt, acceptedAt } of facts.requests) {
    add(answeredAt, `Sie haben „${title}“ abgegeben.`);
    add(acceptedAt, `„${title}“ passt, danke.`);
  }
  return found
    .sort((a, b) => b.at - a.at)
    .slice(0, NEWS_LIMIT)
    .map(({ news }) => news);
}
