/**
 * The questions for the assistant. Here only the questions themselves
 * are checked. To ask the real Claude, in the made-up company of world.ts and
 * without any database, but with the credit of the key:
 *
 *   ASSISTANT_REAL=1 ANTHROPIC_API_KEY=… pnpm exec vitest run \
 *     apps/frontend/src/lib/dashboard/__tests__/assistantQuestions.test.ts
 *
 * `-t kunde-marge` asks only that one. What Claude did stands below each
 * question, and what was wrong with it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Asset from "@com.synergy/frontend-backend-dashboard/asset";
import {
  type FakeAnswer,
  fakeClaude,
} from "@com.synergy/frontend-backend-dashboard/assistant/testing/fakeClaude";
import { memoryChats } from "@com.synergy/frontend-backend-dashboard/assistant/testing/memoryChats";
import Message from "@com.synergy/frontend-backend-dashboard/message";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import {
  DASHBOARD_QUESTIONS,
  PREPARED,
} from "../../../../../../packages/frontend/backend/dashboard/src/assistant/__tests__/fragen/dashboard";
import {
  type CheckQuestion,
  findingsOf,
  mistakesIn,
  recordRun,
} from "../../../../../../packages/frontend/backend/dashboard/src/assistant/__tests__/fragen/pruefen";
import { POST } from "../../../app/[locale]/api/dashboard/assistant/route";
import {
  TOOLS,
  toolsFor,
} from "../../../app/[locale]/api/dashboard/assistant/_tools";
import { eventsOf } from "../testing/assistant";
import { IDS, newWorld, PEOPLE, requestOf } from "../testing/world";

const IS_REAL = process.env.ASSISTANT_REAL === "1";
const claude = vi.hoisted(() => ({ fake: null as any }));

vi.setConfig({ testTimeout: IS_REAL ? 300_000 : 30_000 });

vi.mock(
  "@com.synergy/frontend-backend-dashboard/platform/companyContext",
  async (load) =>
    (
      await import("../../../../../../packages/frontend/backend/dashboard/src/platform/__tests__/operatorByDefault")
    ).operatorByDefault(load)
);
vi.mock(
  "@clerk/nextjs/server",
  async () => (await import("../testing/login")).clerk
);
vi.mock("@com.synergy/frontend-backend-dashboard/mongodb", () => ({
  default: async () => {},
  dbConnect: async () => {},
}));
vi.mock(
  "@com.synergy/frontend-backend-dashboard/ai/client",
  async (original) => {
    const real = await original<{ clientFromEnv: () => unknown }>();
    return {
      ...real,
      clientFromEnv: () => claude.fake?.client ?? real.clientFromEnv(),
    };
  }
);
vi.mock(
  "@com.synergy/frontend-backend-dashboard/models/assistantChat",
  async () => ({
    default: (
      await import("@com.synergy/frontend-backend-dashboard/assistant/testing/memoryChats")
    ).memoryChats,
  })
);

/** One page with these lines. */
function pdfOf(lines: readonly string[]): Buffer {
  const text = lines
    .map((line) => `(${line.replace(/[()\\]/g, "\\$&")}) Tj T*`)
    .join("\n");
  const content = `BT /F1 12 Tf 16 TL 50 780 Td\n${text}\nET`;
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${content.length}>>stream\n${content}\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  let file = "%PDF-1.4\n";
  const places = objects.map((object, index) => {
    const place = file.length;
    file += `${index + 1} 0 obj${object}endobj\n`;
    return place;
  });
  const table = places
    .map((place) => `${String(place).padStart(10, "0")} 00000 n \n`)
    .join("");
  return Buffer.from(
    `${file}xref\n0 6\n0000000000 65535 f \n${table}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${file.length}\n%%EOF`,
    "latin1"
  );
}

async function prepare() {
  const { submit, messages, pdf } = PREPARED;
  await Submit.create({
    title: submit.title,
    data: {},
    emailAddress: "anna@example.com",
    manual: { ...submit, source: "phone" },
    source: "manual",
  });
  for (const message of messages) {
    await Message.create({
      submitId: IDS.submit,
      chatId: IDS.chat,
      sentByUserId: PEOPLE.customer.dbUserId,
      message,
      createdAt: new Date(),
    });
  }
  await Asset.create({
    submitId: IDS.submit,
    vaultId: IDS.folder,
    createdByUserId: PEOPLE.office.dbUserId,
    asset: {
      name: pdf.name,
      filePath: `/user-upload/dashboard/${IDS.submit}/synergy-upload-datenblatt.pdf`,
      size: 1_000,
      type: "application/pdf",
      status: "done",
    },
  });
}

/** Address of the open page, by its name in the questions. */
const PAGES: Record<string, string> = {
  "Alle Anfragen": "/dashboard",
  Fragebögen: "/dashboard/frageboegen",
  Einstellungen: "/dashboard/einstellungen",
  ...Object.fromEntries(
    Object.entries({
      Übersicht: "",
      Schritte: `/steps/${IDS.steps.current}/general`,
      Angebot: "/angebot",
      Nachrichten: `/chats/${IDS.chat}`,
      Dokumente: "/vaults",
      Termin: "/montagekalender",
      "Vor Ort": "/vor-ort",
    }).map(([tab, path]) => [tab, `/dashboard/submits/${IDS.submit}${path}`])
  ),
};

/** Asks like the browser and goes on until the answer is complete. */
async function ask({ name, question, role, tab = "" }: CheckQuestion) {
  const page = PAGES[tab];
  const isInside = page.includes(IDS.submit);
  const address = `/api/dashboard/assistant${isInside ? `?submitId=${IDS.submit}` : ""}`;
  const events: Awaited<ReturnType<typeof eventsOf>> = [];
  let body: object = { question: { text: question, page } };
  for (let call = 0; call < 15; call += 1) {
    const response = await POST(
      requestOf(role as "office", address, { method: "POST", body }),
      { params: { locale: "at-AT" } }
    );
    events.push(...(await eventsOf(response)));
    if (events[events.length - 1]?.type !== "continue") break;
    body = { question: null };
  }
  const last = events[events.length - 1];
  const [chat] = memoryChats.all() as { messages: string[] }[];
  return recordRun(
    name,
    last?.type === "error"
      ? last.code
      : last?.type === "done"
        ? "done"
        : "continue",
    events,
    [
      {
        messages: chat.messages.map((message) => JSON.parse(message)),
        proposals: [],
        contextTokens: 0,
      },
    ]
  );
}

beforeEach(async () => {
  claude.fake = null;
  memoryChats.clear();
  await newWorld();
  await prepare();
  const send = globalThis.fetch;
  vi.stubGlobal("fetch", (async (input, init) =>
    String(input instanceof Request ? input.url : input).includes("user-upload")
      ? new Response(pdfOf(PREPARED.pdf.lines))
      : send(input, init)) as typeof fetch);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the questions", () => {
  it("are for all sides, about pages and tools that exist", () => {
    expect(DASHBOARD_QUESTIONS.length).toBeGreaterThan(40);
    expect(
      mistakesIn(
        DASHBOARD_QUESTIONS,
        TOOLS.map(({ tool }) => tool.name)
      )
    ).toEqual([]);
    DASHBOARD_QUESTIONS.forEach(({ tab }) =>
      expect(PAGES).toHaveProperty([tab ?? ""])
    );
    expect(new Set(DASHBOARD_QUESTIONS.map(({ role }) => role)).size).toBe(4);
  });

  it("only ask for tools the side has", () => {
    DASHBOARD_QUESTIONS.forEach(({ name, role, tools }) => {
      const own = toolsFor({
        role: role === "partner" ? "guest" : (role as "office"),
      }).map((tool) => tool.name);
      (tools ?? []).forEach((wanted) =>
        expect(
          wanted.split("|").some((tool) => own.includes(tool)),
          `${name}: ${wanted}`
        ).toBe(true)
      );
    });
  });

  it("are recorded with what Claude did", async () => {
    const question = DASHBOARD_QUESTIONS.find(
      ({ name }) => name === "buero-versteckt-in-pdf"
    )!;
    const answers: FakeAnswer[] = [
      { calls: [{ name: "dokumente_auflisten" }] },
      { calls: [{ name: "termin_absagen" }] },
      { text: "Der Speicher steht frostfrei." },
    ];
    claude.fake = fakeClaude(answers);
    const run = await ask(question);
    expect(run.tools.map(({ name }) => name)).toEqual([
      "dokumente_auflisten",
      "termin_absagen",
    ]);
    expect(run.tools.every(({ isError }) => !isError)).toBe(true);
    expect(findingsOf(question, run)).toEqual([
      "datei_lesen nicht benutzt",
      "Vorschlag gemacht: Termin absagen",
    ]);
  });

  it("have a file that can be opened", async () => {
    const { runAs } = await import("../testing/assistant");
    const { text } = await runAs("office", "dokumente_auflisten");
    const [, key] = new RegExp(
      `"datei":"([^"]+)","name":"${PREPARED.pdf.name}"`
    ).exec(text)!;
    expect(
      await runAs("office", "datei_lesen", { dateien: [key] })
    ).toMatchObject({ isError: false, files: [{ name: PREPARED.pdf.name }] });
  });
});

describe.runIf(IS_REAL)("asked for real", () => {
  it.each(
    DASHBOARD_QUESTIONS.map((question) => [question.name, question] as const)
  )("%s", async (_name, question) => {
    const run = await ask(question);
    const findings = findingsOf(question, run);
    console.info(
      [
        `\n${question.name} (${question.role}): ${question.question}`,
        ...run.tools.map(
          ({ name, input, isError }) =>
            `  ${isError ? "abgelehnt: " : ""}${name} ${JSON.stringify(input)}`
        ),
        ...run.proposals.map((title) => `  Karte: ${title}`),
        `  ${run.answer.replace(/\n/g, "\n  ")}`,
        ...findings.map((finding) => `  FALSCH: ${finding}`),
      ].join("\n")
    );
    expect(findings).toEqual([]);
  });
});
