/** A notification speaks the language of the person, like a mail. */
import { beforeEach, expect, it, vi } from "vitest";

const { sendApns } = vi.hoisted(() => ({ sendApns: vi.fn() }));
vi.mock("../../db/utils/mongodb", () => ({ dbConnect: vi.fn() }));
vi.mock("../../platform/featureStore", () => ({
  isFeatureOn: async () => true,
}));
vi.mock("../../platform/companyContext", async (load) =>
  (
    await import("../../platform/__tests__/operatorByDefault")
  ).operatorByDefault(load)
);
vi.mock("../apns", async (original) => ({
  ...(await original<typeof import("../apns")>()),
  sendApns,
}));

import { useMemoryDb } from "../../calendar/__tests__/memoryDb";
import { appChannel } from "../../daily/appChannel";
import { type Occasion, OCCASION_KEYS } from "../../daily/notices";
import AppDevice from "../../db/models/appDevice";
import CompanyMember from "../../db/models/companyMember";
import User from "../../db/models/user";
import { noticeOf, type PhoneText } from "../notice";

const db = useMemoryDb([AppDevice, CompanyMember, User]);

/** Somebody with a phone; answers the id. */
async function person(name: string, language?: string): Promise<string> {
  const { _id } = await User.create({
    createdUserAuthId: `clerk_${name}`,
    emailAddress: `${name}@example.com`,
    status: "complete",
    language,
  });
  await AppDevice.create({
    dbUserId: String(_id),
    platform: "ios",
    token: name,
    lastSeenAt: new Date(),
  });
  return String(_id);
}

async function sentTo(
  userId: string,
  occasion: Occasion,
  phone?: PhoneText
): Promise<{ title: string; body: string; link: string }> {
  sendApns.mockClear();
  await appChannel({
    userId,
    notices: [{ occasion, phone, path: "/dashboard/submits/1/chat" }],
  } as unknown as Parameters<typeof appChannel>[0]);
  return sendApns.mock.calls[0][1];
}

beforeEach(() => {
  db.clear();
  vi.stubEnv("APNS_KEY", "schluessel");
  vi.stubEnv("APNS_KEY_ID", "KEY1234567");
  vi.stubEnv("APPLE_TEAM_ID", "TEAM123456");
  sendApns.mockImplementation(async (tokens: string[]) =>
    tokens.map(() => "sent")
  );
});

it("is in English for whoever chose it, and opens the English page", async () => {
  const eva = await person("eva", "en");
  expect(await sentTo(eva, "message")).toEqual({
    title: "New message",
    body: "New message in a project",
    link: "/en/dashboard/submits/1/chat?firma=synergie",
  });
  const events: [Occasion, PhoneText?][] = [
    ...OCCASION_KEYS.map((key): [Occasion] => [key]),
    ["booking", "bookingNew"],
    ["booking", "bookingMoved"],
    ["booking", "bookingCancelled"],
    ["booking", "bookingDeclined"],
  ];
  for (const [occasion, phone] of events) {
    const german = noticeOf(phone ?? occasion, "");
    const { title, body } = await sentTo(eva, occasion, phone);
    expect(title).not.toBe(german.title);
    expect(body).not.toBe(german.body);
  }
});

it("stays German for everybody else", async () => {
  const max = await person("max");
  expect(await sentTo(max, "message")).toEqual(
    noticeOf("message", "/dashboard/submits/1/chat?firma=synergie")
  );
});
