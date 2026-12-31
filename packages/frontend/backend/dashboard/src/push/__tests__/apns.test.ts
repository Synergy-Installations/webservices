import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { createServer, type Http2Server } from "node:http2";
import type { AddressInfo } from "node:net";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { apnsToken, sendApns } from "../apns";
import { noticeOf } from "../notice";

const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const key = {
  key: privateKey.export({ type: "pkcs8", format: "pem" }) as string,
  keyId: "KEY1234567",
  teamId: "TEAM123456",
};
const notice = noticeOf("message", "/dashboard/submits/1/chats/2/messages");

interface Request {
  server: "store" | "development";
  headers: Record<string, unknown>;
  body: any;
}
const requests: Request[] = [];
let answer: (request: Request) => [number, string?];

/** Apple's two servers, on this computer and without TLS. */
const serverFor = (server: Request["server"]) =>
  createServer().on("stream", (stream, headers) => {
    let body = "";
    stream.on("data", (part) => (body += part));
    stream.on("end", () => {
      const request = { server, headers, body: JSON.parse(body) };
      requests.push(request);
      const [status, reason] = answer(request);
      stream.respond({ ":status": status });
      stream.end(reason ? JSON.stringify({ reason }) : undefined);
    });
  });
const servers = {
  store: serverFor("store"),
  development: serverFor("development"),
};
let hosts: { store: string; development: string };

beforeAll(async () => {
  const listen = (server: Http2Server) =>
    new Promise<string>((resolve) =>
      server.listen(0, "127.0.0.1", () =>
        resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)
      )
    );
  hosts = {
    store: await listen(servers.store),
    development: await listen(servers.development),
  };
});
afterAll(() => {
  servers.store.close();
  servers.development.close();
});
beforeEach(() => {
  requests.length = 0;
  answer = () => [200];
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("notifications to iPhones", () => {
  it("are signed with the key of the account", () => {
    const parts = apnsToken(key, 1_800_000_000_000).split(".");
    const [header, claims] = parts
      .slice(0, 2)
      .map((part) => JSON.parse(Buffer.from(part, "base64url").toString()));
    expect(header).toEqual({ alg: "ES256", kid: "KEY1234567" });
    expect(claims).toEqual({ iss: "TEAM123456", iat: 1_800_000_000 });
    expect(
      verify(
        "sha256",
        Buffer.from(parts.slice(0, 2).join(".")),
        { key: createPublicKey(privateKey), dsaEncoding: "ieee-p1363" },
        Buffer.from(parts[2], "base64url")
      )
    ).toBe(true);
  });

  it("take a key whose line breaks were lost in the settings", () => {
    const flat = { ...key, key: key.key.replace(/\n/g, "\\n") };
    expect(() => apnsToken(flat, Date.now())).not.toThrow();
  });

  it("carry the text and the page, for our app", async () => {
    expect(await sendApns(["aa11"], notice, key, hosts)).toEqual(["sent"]);
    const [{ server, headers, body }] = requests;
    expect(server).toBe("store");
    expect(headers).toMatchObject({
      ":path": "/3/device/aa11",
      "apns-topic": "cc.synergie.montagen",
      "apns-push-type": "alert",
    });
    expect(headers.authorization).toMatch(/^bearer .+\..+\..+$/);
    expect(body).toEqual({
      aps: {
        alert: {
          title: "Neue Nachricht",
          body: "Neue Nachricht in einem Projekt",
        },
        sound: "default",
      },
      link: "/at-AT/dashboard/submits/1/chats/2/messages",
    });
  });

  it("tell a removed app from a failure", async () => {
    answer = ({ headers }) =>
      ({
        "/3/device/weg": [410, "Unregistered"] as [number, string],
        "/3/device/falsch": [400, "BadDeviceToken"] as [number, string],
        "/3/device/stau": [429, "TooManyRequests"] as [number, string],
      })[String(headers[":path"])] ?? [200];
    expect(
      await sendApns(["weg", "falsch", "stau", "gut"], notice, key, hosts)
    ).toEqual(["gone", "gone", "failed", "sent"]);
  });

  it("find an app that was installed from Xcode", async () => {
    answer = ({ server }) =>
      server === "store" ? [400, "BadDeviceToken"] : [200];
    expect(await sendApns(["test"], notice, key, hosts)).toEqual(["sent"]);
    expect(requests.map(({ server }) => server)).toEqual([
      "store",
      "development",
    ]);
  });

  it("never throw when Apple cannot be reached", async () => {
    const nowhere = {
      store: "http://127.0.0.1:9",
      development: "http://127.0.0.1:9",
    };
    expect(await sendApns(["aa"], notice, key, nowhere)).toEqual(["failed"]);
  });
});
