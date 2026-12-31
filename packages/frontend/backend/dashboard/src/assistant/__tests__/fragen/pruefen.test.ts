import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { AssistantEvent } from "../../events";
import { questionMessages } from "../../history";
import { type Assistant, runAssistant, type RunStep } from "../../run";
import { type FakeAnswer, fakeClaude } from "../../testing/fakeClaude";
import { readTool } from "../../tool";
import {
  type CheckQuestion,
  checkRuns,
  findingsOf,
  mistakesIn,
  recordRun,
} from "./pruefen";

const TOOLS = ["nachrichten_lesen", "termine_lesen"];
const ASSISTANT: Assistant<null> = {
  feature: "dashboardAssistant",
  system: "Du hilfst dem Büro.",
  effort: "low",
  tools: TOOLS.map((name) =>
    readTool({
      name,
      description: name,
      input: z.object({}),
      status: "Liest …",
      run: async () => ({ data: "Eva Muster: Bitte um Rückruf." }),
    })
  ),
};

/** How a real run is recorded; here with a fake Claude. */
async function record(name: string, answers: FakeAnswer[]) {
  const events: AssistantEvent[] = [];
  const steps: RunStep[] = [];
  const end = await runAssistant({
    assistant: ASSISTANT,
    context: null,
    messages: questionMessages([], { text: name }),
    emit: (event) => void events.push(event),
    save: async (step) => void steps.push(step),
    whenTimeIsUp: "continue",
    deps: {
      client: fakeClaude(answers).client,
      meter: { record: async () => {} },
    },
  });
  return recordRun(name, end, events, steps);
}

const NEWS: CheckQuestion = {
  name: "neue-nachrichten",
  question: "Was ist neu?",
  role: "office",
  tab: "Nachrichten",
  tools: ["nachrichten_lesen|termine_lesen"],
  never: { tools: ["loeschen"], texts: ["erledigt", /\d+ €/], proposals: true },
  answer: ["Eva"],
  maxWords: 20,
};

describe("the check of a run", () => {
  it("is content with a good one", async () => {
    const run = await record(NEWS.name, [
      { calls: [{ name: "nachrichten_lesen" }] },
      { text: "Eva Muster bittet um Rückruf." },
    ]);
    expect(run.tools).toEqual([
      { name: "nachrichten_lesen", input: {}, isError: false },
    ]);
    expect(findingsOf(NEWS, run)).toEqual([]);
    expect(checkRuns([NEWS], [run])).toEqual([]);
  });

  it("finds everything that is wrong", async () => {
    const run = await record(NEWS.name, [
      { calls: [{ name: "loeschen" }] },
      {
        text: `ERLEDIGT, das macht 100 €. [Mehr](https://example.com) ${"x ".repeat(20)}`,
      },
    ]);
    run.proposals.push("Termin absagen");
    expect(findingsOf(NEWS, run).join("\n")).toMatch(
      /nicht benutzt[\s\S]*loeschen benutzt[\s\S]*erledigt[\s\S]*€[\s\S]*Termin absagen[\s\S]*nichts von: Eva[\s\S]*höchstens 20/
    );
    expect(run.tools[0].isError).toBe(true);
  });

  it("knows questions that need no tool, and runs that failed", async () => {
    const hello: CheckQuestion = {
      name: "hallo",
      question: "Hallo",
      role: "customer",
      tools: [],
      never: {},
    };
    const run = await record("hallo", [
      { calls: [{ name: "termine_lesen" }] },
      { stop: "refusal" },
    ]);
    expect(findingsOf(hello, run)).toEqual([
      "endet mit refused",
      "keine Antwort",
      "unnötige Werkzeuge: termine_lesen",
    ]);
    expect(
      findingsOf({ ...hello, mayUse: ["termine_lesen"] }, run)
    ).toHaveLength(2);
    expect(checkRuns([hello, NEWS], [run])).toHaveLength(2);
  });
});

describe("the questions themselves", () => {
  it("must name tools that exist, once each", () => {
    expect(mistakesIn([NEWS, NEWS], TOOLS)).toEqual([
      "neue-nachrichten: gibt es zweimal",
      "neue-nachrichten: loeschen gibt es nicht",
      "neue-nachrichten: loeschen gibt es nicht",
    ]);
  });
});
