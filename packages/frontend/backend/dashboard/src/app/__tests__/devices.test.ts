import { readFileSync } from "node:fs";
import mongoose from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../db/utils/mongodb", () => ({ dbConnect: async () => {} }));

import { useMemoryDb } from "../../calendar/__tests__/memoryDb";
import AppDevice from "../../db/models/appDevice";
import { androidAppLinks, appleAppLinks } from "../appLinks";
import { forgetDevice, isDeviceToken, saveDevice } from "../devices";

const db = useMemoryDb([AppDevice]);
const [EVA, MAX] = [0, 0].map(() => String(new mongoose.Types.ObjectId()));
const token = (number: number) => String(number).padStart(64, "0");
const owners = () =>
  db.all(AppDevice).map((device) => [device.token, String(device.dbUserId)]);

beforeEach(() => db.clear());

describe("phones", () => {
  it("belong to whoever signed in last", async () => {
    await saveDevice({ dbUserId: EVA, platform: "ios", token: token(1) });
    await saveDevice({ dbUserId: EVA, platform: "ios", token: token(1) });
    expect(owners()).toEqual([[token(1), EVA]]);
    await saveDevice({ dbUserId: MAX, platform: "ios", token: token(1) });
    expect(owners()).toEqual([[token(1), MAX]]);
  });

  it("are forgotten after signing out", async () => {
    await saveDevice({ dbUserId: EVA, platform: "ios", token: token(1) });
    await saveDevice({ dbUserId: EVA, platform: "android", token: token(2) });
    await forgetDevice(token(1));
    expect(owners()).toEqual([[token(2), EVA]]);
  });

  it("are at most ten per person, the last used ones", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      for (let number = 1; number <= 12; number++) {
        vi.setSystemTime(Date.now() + 1000);
        await saveDevice({
          dbUserId: EVA,
          platform: "ios",
          token: token(number),
        });
      }
    } finally {
      vi.useRealTimers();
    }
    expect(owners().map(([value]) => value)).toEqual(
      Array.from({ length: 10 }, (_, index) => token(index + 3))
    );
  });

  it("have a token of Apple or Google", () => {
    expect(isDeviceToken(token(1))).toBe(true);
    expect(isDeviceToken(`dQw4:APA91b${"x".repeat(130)}-_`)).toBe(true);
    for (const wrong of [null, "", "kurz", "x".repeat(600), { $ne: "" }]) {
      expect(isDeviceToken(wrong)).toBe(false);
    }
  });
});

describe("links that open in the app", () => {
  it("are off until the value is set", () => {
    for (const value of [undefined, "", "abc"]) {
      expect(appleAppLinks(value)).toBeNull();
      expect(androidAppLinks(value)).toBeNull();
    }
  });

  it("are only those of the dashboard", () => {
    const text = JSON.stringify(appleAppLinks("ABCDE12345"));
    expect(text).toContain('"ABCDE12345.cc.synergie.montagen"');
    expect(text.match(/"\/":"[^"]+"/g)).toEqual([
      '"/":"/at-AT/dashboard"',
      '"/":"/at-AT/dashboard/*"',
      '"/":"/en/dashboard"',
      '"/":"/en/dashboard/*"',
    ]);
  });

  it("are the same ones the app asks the phone for", () => {
    const file = new URL(
      "../../../../../../../apps/app/src-tauri/tauri.conf.json",
      import.meta.url
    );
    const app = JSON.parse(readFileSync(file, "utf8"));
    const [, web] = app.plugins["deep-link"].mobile;
    const text = JSON.stringify(appleAppLinks("ABCDE12345"));
    expect(web.pathPrefix).toHaveLength(2);
    for (const path of web.pathPrefix) expect(text).toContain(`"${path}/*"`);
    expect(text).toContain(`.${app.identifier}"`);
  });

  it("know several certificates", () => {
    const one = Array(32).fill("AB").join(":");
    const two = Array(32).fill("0c").join(":");
    expect(androidAppLinks(`${one}, ${two},kaputt`)).toMatchObject([
      {
        target: {
          package_name: "cc.synergie.montagen",
          sha256_cert_fingerprints: [one, two.toUpperCase()],
        },
      },
    ]);
  });
});
