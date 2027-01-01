import { describe, expect, it } from "vitest";
import type { Block } from "../blocks";
import { diagramOf } from "../diagram";
import {
  confirmedByCard,
  forAssistant,
  processFromAssistant,
} from "../fromAssistant";
import { blockNeeds, switchedOff, triggerNeeds } from "../needs";
import { newProcess, type Process, processErrors } from "../process";

const mail = (confirmed: boolean, body = "Danke."): Block => ({
  id: "mail",
  kind: "action",
  action: {
    kind: "mail",
    to: "customer",
    personId: "",
    subject: "Hallo",
    body,
    confirmed,
  },
});
const ADDRESS = "https://programm.example/hook?key=geheim";
const hook = (url = ADDRESS): Block => ({
  id: "hook",
  kind: "action",
  action: { kind: "webhook", url, fields: [] },
});
const assistant: Block = {
  id: "fotos",
  kind: "assistant",
  instruction: "Sieh dir die Fotos an.",
  allowed: ["tasks"],
  messages: [],
  result: "choice",
  options: ["gut", "schlecht"],
  days: 7,
  confirmed: true,
};
const process = (blocks: Block[], more: Partial<Process> = {}): Process => ({
  ...newProcess("ablauf"),
  name: "Ablauf",
  isOn: true,
  isDraft: false,
  blocks,
  ...more,
});

describe("what Claude drafts", () => {
  /** „Wenn eine Anfrage … Foto anfordern und nach drei Tagen erinnern“ */
  const WISH = {
    name: "Wallbox: Foto",
    isOn: true,
    isDraft: false,
    trigger: { kind: "event", event: "submitCreated" },
    conditions: [],
    blocks: [
      {
        kind: "action",
        action: { kind: "requestMissing", to: "customer", confirmed: true },
      },
      {
        kind: "wait",
        until: { kind: "requests" },
        late: {
          days: 3,
          blocks: [
            {
              kind: "action",
              action: { kind: "taskFor", title: "Anrufen", days: 1 },
            },
          ],
        },
      },
    ],
  };

  it("is a draft and off, whatever Claude says, and nobody has agreed yet", () => {
    const { process: drafted, lost } = processFromAssistant(WISH, null, "neu");
    expect(lost).toBe(0);
    expect(drafted).toMatchObject({ id: "neu", isOn: false, isDraft: true });
    expect(drafted.blocks[0]).toMatchObject({ action: { confirmed: false } });
    expect(confirmedByCard(drafted)).toEqual({
      process: drafted,
      isAsked: false,
    });
  });

  it("gets ids where Claude left them out, and lacks only the yes of a person", () => {
    const { process: drafted } = processFromAssistant(WISH, null, "neu");
    expect(processErrors(drafted, ["neu"])).toEqual({
      b1: "Bitte bestätigen, dass die E-Mail ohne Rückfrage an Kunden geht.",
    });
    expect(diagramOf(drafted).map(({ depth, kind }) => [depth, kind])).toEqual([
      [0, "start"],
      [0, "action"],
      [0, "wait"],
      [1, "way"],
      [1, "action"],
    ]);
  });

  it("counts what is no block", () => {
    const { lost } = processFromAssistant(
      { ...WISH, blocks: [...WISH.blocks, { kind: "deleteProject" }] },
      null,
      "neu"
    );
    expect(lost).toBe(1);
  });

  it("is agreed to only by the card that switches it on", () => {
    const old = process([mail(false)], { isOn: false });
    const { process: on } = processFromAssistant({ isOn: true }, old, "ablauf");
    expect(on.blocks).toEqual([mail(false)]);
    expect(confirmedByCard(on)).toEqual({
      isAsked: true,
      process: { ...on, blocks: [mail(true)] },
    });
  });

  it("asks again when the words to the customer changed", () => {
    const old = process([mail(true)]);
    const same = processFromAssistant({ name: "Neu" }, old, "ablauf");
    expect(confirmedByCard(same.process).isAsked).toBe(false);
    const other = processFromAssistant(
      { blocks: [mail(true, "Jetzt zahlen.")] },
      old,
      "ablauf"
    );
    expect(confirmedByCard(other.process).isAsked).toBe(true);
  });
});

describe("the address of another program", () => {
  it("is not shown to Claude and stays when nothing else is said", () => {
    const old = process([hook()]);
    const shown = forAssistant(old);
    expect(JSON.stringify(shown)).not.toContain("geheim");
    const { process: back } = processFromAssistant(
      { blocks: shown.blocks },
      old,
      "ablauf"
    );
    expect(back.blocks).toEqual([hook()]);
  });

  it("does not come along to another block", () => {
    const { blocks } = forAssistant(process([hook()]));
    const { process: back } = processFromAssistant(
      { blocks: blocks.map((block) => ({ ...block, id: "anderer" })) },
      process([hook()]),
      "ablauf"
    );
    expect(JSON.stringify(back)).not.toContain("geheim");
  });
});

describe("the functions a block needs", () => {
  it("names those that are switched off", () => {
    expect(blockNeeds(hook())).toEqual(["processWebhooks"]);
    expect(blockNeeds(assistant)).toEqual(["processAssistant"]);
    expect(blockNeeds(mail(true))).toEqual([]);
    expect(triggerNeeds({ kind: "webhook", each: "project" })).toEqual([
      "processWebhooks",
    ]);
    expect(
      switchedOff(
        ["processAssistant", "processWebhooks"],
        (key) => key === "processWebhooks"
      )
    ).toEqual(["Assistent in Abläufen"]);
  });
});

it("draws what the assistant may do by itself", () => {
  const [, row] = diagramOf(process([assistant]));
  expect(row.detail).toBe(
    "Sieh dir die Fotos an.\nDarf von selbst: Aufgaben anlegen"
  );
});
