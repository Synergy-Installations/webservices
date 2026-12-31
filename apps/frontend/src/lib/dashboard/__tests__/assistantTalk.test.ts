import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  type FakeAnswer,
  fakeClaude,
} from "@com.synergy/frontend-backend-dashboard/assistant/testing/fakeClaude";
import { memoryChats } from "@com.synergy/frontend-backend-dashboard/assistant/testing/memoryChats";
import {
  DELETE,
  GET,
  POST,
} from "../../../app/[locale]/api/dashboard/assistant/route";
import { eventsOf } from "../testing/assistant";
import {
  IDS,
  newWorld,
  type Person,
  requestOf,
  SECRETS,
  switchFeatures,
} from "../testing/world";

const claude = vi.hoisted(() => ({ current: null as any }));

// Real routes, several in one test: slow while other checks run.
vi.setConfig({ testTimeout: 30_000 });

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
  async (original) => ({
    ...(await original<object>()),
    clientFromEnv: () => claude.current.client,
  })
);
vi.mock(
  "@com.synergy/frontend-backend-dashboard/models/assistantChat",
  async () => ({
    default: (
      await import("@com.synergy/frontend-backend-dashboard/assistant/testing/memoryChats")
    ).memoryChats,
  })
);

const address = (submitId?: string) =>
  `/api/dashboard/assistant${submitId ? `?submitId=${submitId}` : ""}`;

async function ask(
  person: Person | null,
  text: string,
  answers: FakeAnswer[],
  submitId: string | undefined = IDS.submit,
  locale = "at-AT"
) {
  claude.current = fakeClaude(answers);
  const response = await POST(
    requestOf(person, `/${locale}${address(submitId)}`, {
      method: "POST",
      body: { question: { text, page: "/dashboard" } },
    }),
    { params: { locale } }
  );
  return {
    status: response.status,
    events: response.ok ? await eventsOf(response) : [],
    requests: claude.current.requests as any[],
  };
}

const chatOf = async (person: Person, submitId?: string) => {
  const response = await GET(requestOf(person, address(submitId)));
  return response.ok ? (await response.json()).data : response.status;
};

beforeEach(async () => {
  memoryChats.clear();
  await newWorld();
});

describe("a conversation in the dashboard", () => {
  it("answers with the tools of the side and stores what was said", async () => {
    const { events, requests } = await ask("crew", "Was ist offen?", [
      { calls: [{ name: "schritte_lesen" }] },
      { text: "Offen ist: Gerüst bestellen." },
    ]);
    expect(events.at(-1)?.type).toBe("done");
    const names = requests[0].tools.map((tool: any) => tool.name);
    expect(names).toContain("material_lesen");
    expect(names).not.toContain("angebote_lesen");
    expect(requests[0].model).toBe("claude-opus-5-6");
    expect(JSON.stringify(requests[1].messages)).toContain(
      "Dach fotografieren"
    );
    expect(JSON.stringify(await chatOf("crew", IDS.submit))).toContain(
      "Offen ist: Gerüst bestellen."
    );
    // Everybody has their own.
    expect(JSON.stringify(await chatOf("office", IDS.submit))).not.toContain(
      "Offen ist"
    );
  });

  it("speaks the language of the page, with the same instructions", async () => {
    const inBoth = [];
    for (const locale of ["at-AT", "en"]) {
      const answers = [
        { calls: [{ name: "schritte_lesen" }] },
        { text: "Xyz." },
      ];
      inBoth.push(await ask("crew", "Xyz?", answers, IDS.submit, locale));
    }
    const [german, english] = inBoth.map(({ events, requests }) => ({
      status: events.flatMap((event) =>
        event.type === "status" ? [event.text] : []
      ),
      // What Anthropic keeps in its cache, for everybody together.
      kept: JSON.stringify([requests[0].tools, requests[0].system]),
      asked: JSON.stringify(requests[0].messages),
    }));
    expect(german.status).toContain("Liest die Schritte …");
    expect(english.status).toContain("Reading the steps …");
    expect(english.kept).toBe(german.kept);
    expect(german.asked).toContain("Sprache der Seite: Deutsch.");
    expect(english.asked).toContain("Sprache der Seite: Englisch.");
  });

  it("does not run a tool of another side", async () => {
    const { requests } = await ask("crew", "Zeig mir die Angebote", [
      { calls: [{ name: "angebote_lesen" }] },
      { text: "Das sieht nur das Büro." },
    ]);
    const answer = JSON.stringify(requests[1].messages.at(-1));
    expect(answer).toContain('"is_error":true');
    expect(answer).not.toContain(SECRETS.purchase);
  });

  it("is only for who may read the Anfrage", async () => {
    expect((await ask("stranger", "Hallo", [])).status).toBe(403);
    expect((await ask("partner", "Hallo", [], IDS.foreign)).status).toBe(403);
    expect((await ask(null, "Hallo", [])).status).toBe(401);
    expect(await chatOf("stranger", IDS.submit)).toBe(403);
    expect(memoryChats.all()).toEqual([]);
  });

  it("is closed when the switch of the side is off, but can be emptied", async () => {
    await ask("customer", "Wann kommt ihr?", [{ text: "Am Montag." }]);
    await switchFeatures(["dashboardAssistantCustomers"]);
    expect((await ask("customer", "Und dann?", [])).status).toBe(404);
    expect(
      (
        await DELETE(
          requestOf("customer", address(IDS.submit), { method: "DELETE" })
        )
      ).status
    ).toBe(200);
    expect(memoryChats.all()).toEqual([]);
  });
});
