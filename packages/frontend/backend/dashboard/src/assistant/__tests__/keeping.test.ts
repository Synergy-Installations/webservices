import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../db/utils/mongodb", () => ({ dbConnect: async () => undefined }));

import { useMemoryDb } from "../../calendar/__tests__/memoryDb";
import AssistantChat from "../../db/models/assistantChat";
import AssistantPastChat from "../../db/models/assistantPastChat";
import CompanySetup from "../../db/models/companySetup";
import Submit from "../../db/models/submit";
import { runAsCompany } from "../../platform/companyContext";
import { OPERATOR_ID } from "../../platform/tenant";
import { DAY_MS } from "../../rateLimit/window";
import {
  expiresAtOf,
  isShorter,
  KEEP_RULES,
  readKeepingValue,
  STANDARD_KEEPING,
} from "../keeping";
import {
  applyKeeping,
  countWithKeeping,
  countWithSubmitKeeping,
  readKeeping,
  ruleFor,
  saveKeeping,
  saveSubmitKeeping,
} from "../keepingStore";

const db = useMemoryDb([
  AssistantChat,
  AssistantPastChat,
  CompanySetup,
  Submit,
]);
const FIRMA = "c0000000000000000000000a";
const PROJECT = "0000000000000000000000b1";
const OTHER = "0000000000000000000000b2";
const here = <T>(work: () => Promise<T>) => runAsCompany(OPERATOR_ID, work);
const there = <T>(work: () => Promise<T>) => runAsCompany(FIRMA, work);

const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);
let people = 0;
const chat = (
  days: number,
  submitId: string | null,
  { past = false, ...more }: { past?: boolean; [key: string]: unknown } = {}
) =>
  (past ? AssistantPastChat : AssistantChat)
    .create({
      ownerId: String((people += 1)).padStart(24, "0"),
      submitId,
      messages: [
        '{"role":"user","content":[{"type":"text","text":"Wo ist das Kabel?"}]}',
      ],
      title: "Wo ist das Kabel?",
      lastAt: daysAgo(days),
      ...more,
    })
    .then(({ _id }) => String(_id));
const stored = (id: string) =>
  [...db.all(AssistantChat), ...db.all(AssistantPastChat)].find(
    ({ _id }) => String(_id) === id
  )!;

beforeEach(async () => {
  db.clear();
  for (const [_id, work] of [
    [PROJECT, here],
    [OTHER, here],
  ] as const) {
    await work(() => Submit.create({ _id, data: {} }));
  }
});

describe("the rules", () => {
  it("count from the last message, „project“ never ends", () => {
    const last = new Date("2027-01-01T10:00:00Z");
    expect(expiresAtOf("project", last)).toBeNull();
    expect(expiresAtOf("30d", last)).toEqual(new Date("2027-01-31T10:00:00Z"));
    expect(expiresAtOf("1y", last)!.getUTCFullYear()).toBe(2028);
    expect(expiresAtOf("7y", last)!.getUTCFullYear()).toBe(2034);
  });

  it("are in the order from long to short", () => {
    KEEP_RULES.slice(1).forEach((rule, index) => {
      expect(isShorter(rule, KEEP_RULES[index])).toBe(true);
      expect(isShorter(KEEP_RULES[index], rule)).toBe(false);
    });
    expect(isShorter("1y", "1y")).toBe(false);
  });

  it.each([
    [undefined, STANDARD_KEEPING],
    ["text", STANDARD_KEEPING],
    [{ projects: "nie", others: "project" }, STANDARD_KEEPING],
    [{ projects: "30d" }, { projects: "30d", others: "3y" }],
    [
      { projects: "7y", others: "1y" },
      { projects: "7y", others: "1y" },
    ],
  ])("read %j", (value, expected) => {
    expect(readKeepingValue(value)).toEqual(expected);
  });
});

describe("how long a conversation is kept", () => {
  it("is the standard without any setting, in every company", async () => {
    for (const company of [here, there]) {
      expect(await company(readKeeping)).toEqual({
        projects: "project",
        others: "3y",
      });
      expect(await company(() => ruleFor(null))).toBe("3y");
    }
    expect(await here(() => ruleFor(PROJECT))).toBe("project");
  });

  it("may be another one for a single Anfrage", async () => {
    await here(() => saveSubmitKeeping(PROJECT, "1y"));
    expect(await here(() => ruleFor(PROJECT))).toBe("1y");
    expect(await here(() => ruleFor(OTHER))).toBe("project");
    await here(() => saveSubmitKeeping(PROJECT, null));
    expect(await here(() => ruleFor(PROJECT))).toBe("project");
  });

  it("is set on conversations from before, which also get a name", async () => {
    const updatedAt = daysAgo(10);
    const old = await here(() =>
      chat(0, PROJECT, {
        lastAt: null,
        title: null,
        expiresAt: daysAgo(-20),
      })
    );
    db.of("AssistantChat").get(old)!.updatedAt = updatedAt;
    await here(() => applyKeeping());
    expect(stored(old)).toMatchObject({
      title: "Wo ist das Kabel?",
      words: ["wo", "ist", "das", "kabel"],
      lastAt: updatedAt,
      keep: "project",
      expiresAt: null,
      updatedAt,
    });
  });

  it("follows the company, except where an Anfrage has its own", async () => {
    const ids = await here(async () => ({
      project: await chat(10, PROJECT),
      past: await chat(10, PROJECT, { past: true }),
      special: await chat(10, OTHER),
      other: await chat(10, null),
    }));
    await here(async () => {
      await saveSubmitKeeping(OTHER, "7y");
      await saveKeeping({ projects: "1y", others: "30d" });
      expect(await applyKeeping()).toBe(true);
    });
    const days = (id: string) =>
      Math.round((stored(id).expiresAt - Date.now()) / DAY_MS);
    expect(days(ids.project)).toBe(355);
    expect(days(ids.past)).toBe(355);
    expect(days(ids.special)).toBe(Math.round(7 * 365.25 - 10));
    expect(days(ids.other)).toBe(20);
    // And back again, without a date for Mongo.
    await here(async () => {
      await saveKeeping(STANDARD_KEEPING);
      await applyKeeping();
    });
    expect(stored(ids.project).expiresAt).toBeNull();
    expect(stored(ids.past).expiresAt).toBeNull();
  });

  it("comes along in pieces if there are many", async () => {
    await here(async () => {
      for (let index = 0; index < 230; index += 1) await chat(1, PROJECT);
      expect(await applyKeeping(-1)).toBe(false);
      expect(db.all(AssistantChat).some(({ keep }) => keep)).toBe(false);
      expect(await applyKeeping()).toBe(true);
    });
    expect(db.all(AssistantChat).every(({ keep }) => keep === "project")).toBe(
      true
    );
  });
});

describe("keeping it shorter", () => {
  it("says how many go at once, running and earlier ones", async () => {
    await here(async () => {
      await chat(400, PROJECT);
      await chat(400, PROJECT, { past: true });
      await chat(200, PROJECT);
      await chat(400, null);
      await chat(2_000, null);
    });
    await there(() => chat(4_000, null));
    await here(async () => {
      const count = (projects: "1y" | "7y", others: "1y" | "3y" | "7y") =>
        countWithKeeping({ projects, others });
      expect(await count("1y", "3y")).toBe(2);
      expect(await count("7y", "3y")).toBe(0);
      // The one of 2.000 days goes anyway, with the three years of today.
      expect(await count("1y", "1y")).toBe(3);
      // Longer, or as before: nothing to ask.
      expect(
        await countWithKeeping({ projects: "project", others: "7y" })
      ).toBeNull();
      expect(await countWithKeeping(STANDARD_KEEPING)).toBeNull();
    });
  });

  it("does not count Anfragen with a rule of their own", async () => {
    await here(async () => {
      await chat(400, PROJECT);
      await chat(400, OTHER);
      await saveSubmitKeeping(OTHER, "project");
      expect(await countWithKeeping({ projects: "1y", others: "3y" })).toBe(1);
      expect(await countWithSubmitKeeping(OTHER, "1y")).toBe(1);
      expect(await countWithSubmitKeeping(OTHER, "7y")).toBe(0);
      // Back to the company, which keeps as long.
      expect(await countWithSubmitKeeping(OTHER, null)).toBeNull();
      await saveKeeping({ projects: "30d", others: "3y" });
      expect(await countWithSubmitKeeping(OTHER, null)).toBe(1);
    });
  });
});

describe("companies", () => {
  it("decide only for themselves", async () => {
    const own = await here(() => chat(10, null));
    const foreign = await there(() => chat(10, null));
    await there(async () => {
      await saveKeeping({ projects: "30d", others: "30d" });
      await applyKeeping();
    });
    await here(() => applyKeeping());
    expect(stored(foreign).keep).toBe("30d");
    expect(stored(own).keep).toBe("3y");
    expect(await here(readKeeping)).toEqual(STANDARD_KEEPING);
  });
});
