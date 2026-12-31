import mongoose from "mongoose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { state, sendApns, sendFcm } = vi.hoisted(() => ({
  state: { on: true },
  sendApns: vi.fn(),
  sendFcm: vi.fn(),
}));
vi.mock("../../platform/featureStore", () => ({
  isFeatureOn: async () => state.on,
}));
vi.mock("../apns", async (original) => ({
  ...(await original<typeof import("../apns")>()),
  sendApns,
}));
vi.mock("../fcm", async (original) => ({
  ...(await original<typeof import("../fcm")>()),
  sendFcm,
}));

import { useMemoryDb } from "../../calendar/__tests__/memoryDb";
import AppDevice from "../../db/models/appDevice";
import { noticeOf } from "../notice";
import { sendPush } from "../sendPush";

const db = useMemoryDb([AppDevice]);
const [EVA, MAX] = [0, 0].map(() => String(new mongoose.Types.ObjectId()));
const notice = noticeOf("message", "/dashboard/submits/1");
const device = (dbUserId: string, platform: string, token: string) =>
  AppDevice.create({ dbUserId, platform, token, lastSeenAt: new Date() });

beforeEach(async () => {
  db.clear();
  state.on = true;
  vi.stubEnv("APNS_KEY", "schluessel");
  vi.stubEnv("APNS_KEY_ID", "KEY1234567");
  vi.stubEnv("APPLE_TEAM_ID", "TEAM123456");
  vi.stubEnv(
    "FCM_SERVICE_ACCOUNT",
    '{"project_id":"x","client_email":"x","private_key":"x"}'
  );
  const allSent = async (tokens: string[]) => tokens.map(() => "sent");
  sendApns.mockReset().mockImplementation(allSent);
  sendFcm.mockReset().mockImplementation(allSent);
  await device(EVA, "ios", "eva-iphone");
  await device(EVA, "android", "eva-pixel");
  await device(MAX, "ios", "max-iphone");
});
afterEach(() => vi.unstubAllEnvs());

describe("sendPush", () => {
  it("reaches all phones of these people and nobody else's", async () => {
    await sendPush([EVA], notice);
    expect(sendApns.mock.calls[0].slice(0, 2)).toEqual([
      ["eva-iphone"],
      notice,
    ]);
    expect(sendFcm.mock.calls[0].slice(0, 2)).toEqual([["eva-pixel"], notice]);
  });

  it("does nothing while it is switched off or nobody is meant", async () => {
    await sendPush([], notice);
    state.on = false;
    await sendPush([EVA], notice);
    expect(sendApns).not.toHaveBeenCalled();
    expect(sendFcm).not.toHaveBeenCalled();
  });

  it("leaves out phones there is no key for", async () => {
    vi.stubEnv("FCM_SERVICE_ACCOUNT", "");
    await sendPush([EVA], notice);
    expect(sendApns).toHaveBeenCalled();
    expect(sendFcm).not.toHaveBeenCalled();
    vi.stubEnv("APNS_KEY", "");
    sendApns.mockClear();
    await sendPush([EVA], notice);
    expect(sendApns).not.toHaveBeenCalled();
  });

  it("forgets phones without the app, not those with a failure", async () => {
    sendApns.mockResolvedValue(["gone", "failed"]);
    await sendPush([EVA, MAX], notice);
    expect(db.all(AppDevice).map(({ token }) => token)).toEqual([
      "eva-pixel",
      "max-iphone",
    ]);
  });

  it("never throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    sendApns.mockRejectedValue(new Error("kaputt"));
    await expect(sendPush([EVA], notice)).resolves.toBeUndefined();
  });
});
