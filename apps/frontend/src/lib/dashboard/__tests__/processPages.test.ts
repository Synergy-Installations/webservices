/**
 * The pages of „Abläufe“, drawn with the real store and answers as the
 * server gives them: every block opens, and in English nothing of ours is
 * left in German.
 */
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Provider } from "react-redux";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { builderApi } from "@com.synergy/frontend-backend-dashboard/api/builder";
import { processesApi } from "@com.synergy/frontend-backend-dashboard/api/processes";
import { meApi } from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  FEATURE_KEYS,
  resolveFeatures,
} from "@com.synergy/frontend-backend-dashboard/platform/features";
import {
  type Block,
  EMPTY_EXTRA_ACTIONS,
} from "@com.synergy/frontend-backend-dashboard/processes/blocks";
import { diagramOf } from "@com.synergy/frontend-backend-dashboard/processes/diagram";
import {
  newProcess,
  type Process,
} from "@com.synergy/frontend-backend-dashboard/processes/process";
import type { ProcessRunView } from "@com.synergy/frontend-backend-dashboard/processes/runView";
import {
  processForService,
  SMALL_PROCESSES,
} from "@com.synergy/frontend-backend-dashboard/processes/shipped";
import { allBlocks } from "@com.synergy/frontend-backend-dashboard/processes/tree";
import { makeStore } from "@com.synergy/frontend-backend-dashboard/store";
import { EnglishWords } from "@com.synergy/frontend-ui/language/EnglishWords";
import { BlockDialog } from "@com.synergy/frontend-ui/processes/BlockDialogs";
import { LogPanel } from "@com.synergy/frontend-ui/processes/LogPanel";
import { ProcessDiagramView } from "@com.synergy/frontend-ui/processes/ProcessDiagramView";
import { ProcessEditor } from "@com.synergy/frontend-ui/processes/ProcessEditor";
import { ProcessesPage } from "@com.synergy/frontend-ui/processes/ProcessesPage";
import { ProjectProcesses } from "@com.synergy/frontend-ui/processes/ProjectProcesses";
import { shownWords, stillGerman } from "../testing/stillGerman";

vi.mock("@com.synergy/frontend-shared-internationalization/routing", () => ({
  Link: ({ children }: { children: unknown }) =>
    createElement("a", null, children as string),
  useRouter: () => ({}),
  usePathname: () => "/dashboard",
}));

const SUBMIT = "64b000000000000000000001";
const store = makeStore();
const put = (action: unknown) => store.dispatch(action as any);

/** Every kind of block, and every action only an „Ablauf“ has. */
const assistant: Block = {
  id: "assistent",
  kind: "assistant",
  instruction: "Xyz",
  allowed: ["tasks", "messages"],
  messages: [{ id: "n", to: "customer", subject: "Xyz", body: "Xyz" }],
  result: "choice",
  options: ["Xyz", "Zyx"],
  days: 7,
  confirmed: false,
};
const EVERYTHING: Process = {
  ...newProcess("alles"),
  name: "Xyz",
  isOn: true,
  trigger: { kind: "webhook", each: "project" },
  inputs: [{ key: "angabe", name: "Xyz", from: "data.source" }],
  blocks: [
    ...Object.values(EMPTY_EXTRA_ACTIONS).map(
      (action): Block => ({ id: `a-${action.kind}`, kind: "action", action })
    ),
    assistant,
    {
      id: "weg",
      kind: "branch",
      paths: [
        {
          id: "w",
          conditions: [
            { kind: "result", is: true, blockId: "assistent", option: "Xyz" },
            { kind: "happened", is: false, event: "offerAccepted" },
            { kind: "missing", is: true },
            { kind: "input", is: true, key: "angabe", text: "Xyz" },
          ],
          blocks: [],
        },
      ],
      otherwise: [{ id: "ende", kind: "end", note: "" }],
    },
    {
      id: "tag",
      kind: "wait",
      until: { kind: "date", of: "booking", fieldId: "", day: "", offset: -2 },
      late: { days: 3, blocks: [] },
    },
    {
      id: "zeit",
      kind: "wait",
      until: { kind: "duration", amount: 1, unit: "hours" },
      late: null,
    },
    {
      id: "warten",
      kind: "wait",
      until: { kind: "event", events: ["offerAccepted", "offerDeclined"] },
      late: { days: 1, blocks: [] },
    },
    {
      id: "frage",
      kind: "approval",
      text: "",
      to: "office",
      personId: "",
      days: 3,
      no: [],
    },
  ],
};
const SHIPPED = processForService({ key: "wallbox", name: "Xyz" });
/** What the company and the shipped processes have written themselves. */
const THEIRS = [SHIPPED, SMALL_PROCESSES, "Kunde", "Zustimmung"];

const run = (more: Partial<ProcessRunView>): ProcessRunView => ({
  _id: "64b0000000000000000000a1",
  processId: "alles",
  name: "Xyz",
  version: 1,
  submitId: SUBMIT,
  project: "Xyz",
  state: "waiting",
  isByHand: true,
  startedAt: "2027-01-01T08:00:00Z",
  endedAt: null,
  note: "",
  current: {
    words: "Xyz",
    question: "",
    waitsFor: "event",
    since: "2026-12-29T08:00:00Z",
    lateAt: null,
    dueAt: null,
  },
  steps: [],
  cards: [],
  buttons: ["go", "skip", "pause", "stop"],
  cost: 0,
  ...more,
});
const RUNS: ProcessRunView[] = [
  run({}),
  run({
    _id: "64b0000000000000000000a2",
    buttons: ["answer", "pause", "stop"],
    current: {
      words: "Xyz",
      question: "Xyz?",
      waitsFor: "approval",
      since: null,
      lateAt: null,
      dueAt: null,
    },
  }),
  run({
    _id: "64b0000000000000000000a3",
    state: "stuck",
    note: "Im Kalender ist gerade kein Tag frei.",
    buttons: ["retry", "skip", "stop"],
  }),
  run({
    _id: "64b0000000000000000000a4",
    cost: 0.123,
    current: {
      words: "Xyz",
      question: "",
      waitsFor: "cards",
      since: null,
      lateAt: null,
      dueAt: null,
    },
    cards: [
      {
        id: "k",
        words: "Xyz",
        why: "Xyz",
        lines: [
          { label: "Xyz", value: "Xyz", field: "body", isLong: true, max: 99 },
        ],
        state: "open",
        text: "",
      } as never,
    ],
  }),
];

const answer = (data: unknown) => ({ success: true, data }) as any;
beforeAll(async () => {
  const states = resolveFeatures(
    Object.fromEntries(FEATURE_KEYS.map((key) => [key, { on: true }]))
  );
  await put(
    meApi.util.upsertQueryData(
      "getMe",
      undefined,
      answer({
        userId: "clerk_eva",
        dbUserId: "1".repeat(24),
        role: "admin",
        isAdmin: true,
        isMontageAdmin: true,
        accessRights: ["all:*"],
        company: { id: "synergie", name: "Example", kind: "operator" },
        companies: [],
        features: Object.fromEntries(
          FEATURE_KEYS.map((key) => [key, states[key].config])
        ),
      })
    )
  );
  const processes = [EVERYTHING, { ...SHIPPED, id: "eigener" }];
  await put(
    builderApi.util.upsertQueryData(
      "getSetup",
      "processes",
      answer({ value: { isPaused: true, processes }, version: 1 })
    )
  );
  await put(
    processesApi.util.upsertQueryData(
      "getProcessOverview",
      undefined,
      answer({
        counts: { alles: { live: 3, stuck: 1, done: 4 } },
        hooks: [
          {
            kind: "in",
            processId: "alles",
            createdAt: "2027-01-01T08:00:00Z",
            lastUsedAt: null,
          },
        ],
        mayHaveHooks: true,
      })
    )
  );
  await put(
    processesApi.util.upsertQueryData(
      "getProcessRuns",
      { process: undefined, filter: "all", before: undefined },
      answer({ runs: RUNS, hasMore: true })
    )
  );
  await put(
    processesApi.util.upsertQueryData(
      "getProjectProcesses",
      SUBMIT,
      answer({
        isPaused: false,
        mayManage: true,
        needsWork: false,
        runs: RUNS,
        startable: [{ id: "alles", name: "Xyz", note: "" }],
      })
    )
  );
});

const htmlOf = (page: ReactElement, isEnglish = false) =>
  renderToStaticMarkup(
    createElement(
      Provider,
      { store } as any,
      isEnglish ? createElement(EnglishWords, null, page) : page
    )
  );
const nothing = () => undefined;
const editorOf = (process: Process) =>
  createElement(ProcessEditor, {
    process,
    processes: [process],
    isStored: true,
    isDirty: false,
    sentErrors: {},
    saveRow: null,
    onChange: nothing,
    onBack: nothing,
    onCopy: nothing,
    onRemove: nothing,
  });
const dialogOf = (process: Process, block: Block | null) =>
  createElement(BlockDialog, {
    process,
    block,
    choices: {
      people: [],
      fields: [],
      templates: [],
      stepTitles: [],
      services: [],
      processes: [],
      names: {},
    },
    errors: {},
    isStored: true,
    onChange: nothing,
    onClose: nothing,
  });

describe("the pages of „Abläufe“", () => {
  it.each([
    ["the list", () => createElement(ProcessesPage)],
    ["the editor", () => editorOf(EVERYTHING)],
    ["the editor with a shipped one", () => editorOf(SHIPPED)],
    ["the log", () => createElement(LogPanel, {})],
    [
      "the card in a project",
      () => createElement(ProjectProcesses, { submitId: SUBMIT }),
    ],
    ["the start of a process", () => dialogOf(EVERYTHING, null)],
    [
      "the start with an event",
      () => dialogOf({ ...SHIPPED, conditions: [] }, null),
    ],
    ...allBlocks(EVERYTHING.blocks).map(
      ({ block }) =>
        [`the block ${block.id}`, () => dialogOf(EVERYTHING, block)] as const
    ),
  ] as [string, () => ReactElement][])(
    "%s has no German left in English",
    (_name, page) => {
      expect(shownWords(htmlOf(page())).length).toBeGreaterThan(3);
      const shown = shownWords(htmlOf(page(), true));
      expect(stillGerman(shown, THEIRS)).toEqual([]);
    }
  );

  it("says in the list what runs, what is stuck, and that all stands still", () => {
    const html = htmlOf(createElement(ProcessesPage));
    for (const text of [
      "Läuft gerade 2-mal",
      "1-mal hängt er",
      "4-mal fertig in 30 Tagen",
      "Entwurf, bitte prüfen",
      "Nichts beginnt und nichts geht weiter, bis Sie wieder ausschalten.",
    ]) {
      expect(html).toContain(text);
    }
  });

  it("has a „+“ before, between and after the blocks, also inside", () => {
    const html = htmlOf(editorOf(SHIPPED));
    const plus = html.match(
      /aria-label="(Hier einen Baustein einfügen|Baustein hinzufügen)"/g
    );
    const blocks = allBlocks(SHIPPED.blocks).length;
    expect(plus!.length).toBeGreaterThan(blocks);
    // What is missing stands at the block.
    expect(html).toContain("Bitte bestätigen, dass");
  });

  it("draws what nobody can change here without buttons", () => {
    const html = htmlOf(
      createElement(ProcessDiagramView, {
        rows: diagramOf(SHIPPED),
        label: "Ablauf",
      })
    );
    expect(html).not.toContain("<button");
    expect(html).toContain("Übergabe machen");
  });
});
