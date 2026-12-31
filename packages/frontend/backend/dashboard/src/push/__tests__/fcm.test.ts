import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fcmAssertion, readFcmAccount, sendFcm } from "../fcm";
import { noticeOf } from "../notice";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const accountOf = (name: string) => ({
  project_id: "beispiel",
  client_email: `${name}@beispiel.example`,
  private_key: privateKey.export({ type: "pkcs8", format: "pem" }) as string,
});
const notice = noticeOf("bookingMoved", "/dashboard/montagekalender");
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const calls: { url: string; init: any }[] = [];
let answer: (url: string, init: any) => Response;

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal("fetch", async (url: string, init: any) => {
    calls.push({ url, init });
    return url.includes("oauth2")
      ? json({ access_token: "zugang", expires_in: 3600 })
      : answer(url, init);
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

describe("notifications to Android phones", () => {
  it("need the complete file of the service account", () => {
    const account = accountOf("a");
    expect(readFcmAccount(JSON.stringify(account))).toEqual(account);
    for (const wrong of ["", "kein json", "null", '{"project_id":"x"}']) {
      expect(readFcmAccount(wrong)).toBeNull();
    }
  });

  it("are signed by the service account", () => {
    const parts = fcmAssertion(accountOf("a"), 1_800_000_000_000).split(".");
    expect(
      JSON.parse(Buffer.from(parts[1], "base64url").toString())
    ).toMatchObject({
      iss: "a@beispiel.example",
      iat: 1_800_000_000,
      exp: 1_800_003_600,
    });
    expect(
      verify(
        "sha256",
        Buffer.from(parts.slice(0, 2).join(".")),
        createPublicKey(privateKey),
        Buffer.from(parts[2], "base64url")
      )
    ).toBe(true);
  });

  it("carry the text and the page, and ask for access only once", async () => {
    answer = () => json({ name: "ok" });
    const account = accountOf("b");
    expect(await sendFcm(["eins", "zwei"], notice, account)).toEqual([
      "sent",
      "sent",
    ]);
    await sendFcm(["drei"], notice, account);
    expect(calls.filter(({ url }) => url.includes("oauth2"))).toHaveLength(1);

    const { url, init } = calls[1];
    expect(url).toBe(
      "https://fcm.googleapis.com/v1/projects/beispiel/messages:send"
    );
    expect(init.headers.Authorization).toBe("Bearer zugang");
    expect(JSON.parse(init.body).message).toMatchObject({
      token: "eins",
      notification: {
        title: "Termin verschoben",
        body: "Ein Montagetermin hat sich geändert",
      },
      data: { link: "/at-AT/dashboard/montagekalender" },
      android: { notification: { channel_id: "projekte" } },
    });
  });

  it("tell a removed app from a failure", async () => {
    answer = (_, { body }) =>
      ({
        weg: json({ error: { details: [{ errorCode: "UNREGISTERED" }] } }, 404),
        fremd: json(
          { error: { details: [{ errorCode: "SENDER_ID_MISMATCH" }] } },
          403
        ),
        stau: json({ error: { details: [] } }, 503),
      })[JSON.parse(body).message.token as string] ?? json({});
    expect(
      await sendFcm(["weg", "fremd", "stau", "gut"], notice, accountOf("c"))
    ).toEqual(["gone", "gone", "failed", "sent"]);
  });

  it("never throw when Google refuses the account", async () => {
    vi.stubGlobal("fetch", async () => json({}, 401));
    expect(await sendFcm(["eins"], notice, accountOf("d"))).toEqual(["failed"]);
  });
});
