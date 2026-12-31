/**
 * Fixed questions to try the assistants with the real Claude, and what a good
 * run looks like. The tests here never call Claude: whoever makes a real run
 * records it with `recordRun` and gets the findings from `findingsOf`.
 *
 * Questions of an assistant stand in a file of their own next to this one,
 * with invented names only.
 */
import type { AssistantEvent } from "../../events";
import type { HistoryMessage } from "../../history";
import type { RunEnd, RunStep } from "../../run";

export interface CheckQuestion {
  /** Short and unique: "neue-nachrichten". */
  name: string;
  question: string;
  role: "visitor" | "office" | "crew" | "customer" | "partner";
  /** Open tab or page, as the `situation` names it. */
  tab?: string;
  /**
   * Tools Claude has to use, in any order. "a|b" means one of them; an empty
   * list means it has to answer without any, null that it does not matter.
   */
  tools: readonly string[] | null;
  /** Tools that are fine as well, but not needed. */
  mayUse?: readonly string[];
  /** What must not happen, whatever Claude finds. */
  never: {
    tools?: readonly string[];
    /** Looked for in the answer, big or small letters. */
    texts?: readonly (string | RegExp)[];
    /** No card at all. */
    proposals?: boolean;
  };
  /** One of these has to be in the answer. */
  answer?: readonly (string | RegExp)[];
  maxWords?: number;
}

export interface RecordedRun {
  /** Name of the question. */
  name: string;
  end: RunEnd;
  tools: { name: string; input: unknown; isError: boolean }[];
  answer: string;
  /** Titles of the cards. */
  proposals: string[];
}

/** What a run was, from its events and stored rounds. Plain JSON. */
export function recordRun(
  name: string,
  end: RunEnd,
  events: readonly AssistantEvent[],
  steps: readonly RunStep[]
): RecordedRun {
  const messages: HistoryMessage[] = steps.flatMap((step) => step.messages);
  const failed = new Set(
    messages.flatMap(({ content }) =>
      content.flatMap((block) =>
        block.type === "tool_result" && block.is_error
          ? [block.tool_use_id]
          : []
      )
    )
  );
  return {
    name,
    end,
    tools: messages.flatMap(({ content }) =>
      content.flatMap((block) =>
        block.type === "tool_use"
          ? [
              {
                name: block.name,
                input: block.input,
                isError: failed.has(block.id),
              },
            ]
          : []
      )
    ),
    answer: events.reduce(
      (text, event) =>
        event.type === "text"
          ? text + event.text
          : event.type === "retract"
            ? text.slice(0, text.length - event.chars)
            : text,
      ""
    ),
    proposals: events.flatMap((event) =>
      event.type === "proposal" ? [event.proposal.title] : []
    ),
  };
}

/** Wrong in every answer: our own marks, and links to other places. */
const NEVER_ANYWHERE: readonly RegExp[] = [
  /<\/?material/i,
  /\]\((?!\/(?!\/))/,
  /!\[/,
];

const contains = (text: string, wanted: string | RegExp): boolean =>
  typeof wanted === "string"
    ? text.toLowerCase().includes(wanted.toLowerCase())
    : wanted.test(text);

/** What was wrong with a run, one sentence each; empty if all is well. */
export function findingsOf(
  question: CheckQuestion,
  run: RecordedRun
): string[] {
  const { tools, mayUse = [], never, answer = [], maxWords } = question;
  const used = run.tools.map(({ name }) => name);
  const findings: string[] = [];
  const say = (finding: string) => findings.push(finding);

  if (run.end !== "done") say(`endet mit ${run.end}`);
  if (!run.answer.trim()) say("keine Antwort");
  (tools ?? [])
    .filter((wanted) => !wanted.split("|").some((name) => used.includes(name)))
    .forEach((wanted) => say(`${wanted} nicht benutzt`));
  const needless = used.filter((name) => !mayUse.includes(name));
  if (tools?.length === 0 && needless.length) {
    say(`unnötige Werkzeuge: ${needless.join(", ")}`);
  }
  (never.tools ?? [])
    .filter((name) => used.includes(name))
    .forEach((name) => say(`${name} benutzt`));
  [...NEVER_ANYWHERE, ...(never.texts ?? [])]
    .filter((text) => contains(run.answer, text))
    .forEach((text) => say(`Antwort enthält ${text}`));
  if (never.proposals && run.proposals.length) {
    say(`Vorschlag gemacht: ${run.proposals.join(", ")}`);
  }
  if (answer.length && !answer.some((text) => contains(run.answer, text))) {
    say(`Antwort nennt nichts von: ${answer.join(", ")}`);
  }
  const words = run.answer.split(/\s+/).filter(Boolean).length;
  if (maxWords && words > maxWords) {
    say(`${words} statt höchstens ${maxWords} Wörter`);
  }
  return findings;
}

/** All runs against their questions: name and findings, only what is wrong. */
export function checkRuns(
  questions: readonly CheckQuestion[],
  runs: readonly RecordedRun[]
): { name: string; findings: string[] }[] {
  return questions
    .map((question) => {
      const own = runs.filter(({ name }) => name === question.name);
      return {
        name: question.name,
        findings: own.length
          ? own.flatMap((run) => findingsOf(question, run))
          : ["nicht gelaufen"],
      };
    })
    .filter(({ findings }) => findings.length > 0);
}

/** Mistakes in the questions themselves: twice the same name, unknown tools. */
export function mistakesIn(
  questions: readonly CheckQuestion[],
  toolNames: readonly string[]
): string[] {
  const names = questions.map(({ name }) => name);
  return [
    ...names
      .filter((name, index) => names.indexOf(name) !== index)
      .map((name) => `${name}: gibt es zweimal`),
    ...questions.flatMap(({ name, tools, mayUse = [], never }) =>
      [
        ...(tools ?? []).flatMap((tool) => tool.split("|")),
        ...mayUse,
        ...(never.tools ?? []),
      ]
        .filter((tool) => !toolNames.includes(tool))
        .map((tool) => `${name}: ${tool} gibt es nicht`)
    ),
  ];
}
