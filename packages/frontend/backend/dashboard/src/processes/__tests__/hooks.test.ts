import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AddressRefused,
  isInternalAddress,
  postPublic,
  publicLookup,
} from "../../platform/publicAddress";

vi.mock("../../platform/companyContext", () => ({
  currentCompanyId: () => "aaaaaaaaaaaaaaaaaaaaaaaa",
}));
const { answer } = vi.hoisted(() => ({
  answer: { addresses: [] as { address: string; family: number }[] },
}));
vi.mock("node:dns", () => {
  const lookup = (
    _host: string,
    _options: object,
    done: (error: Error | null, found: unknown) => void
  ) => done(null, answer.addresses);
  return { default: { lookup }, lookup };
});

import {
  HOOK_HEADERS,
  hookSecret,
  isSignatureRight,
  knowsSecret,
  signatureFor,
} from "../hookSecret";
import { inputsFrom, valueAt } from "../process";

describe("addresses of other programs", () => {
  it("internal ones are refused, however they are written", () => {
    for (const address of [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.1",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "::1",
      "::",
      "::ffff:10.0.0.1",
      "::ffff:7f00:1",
      "::127.0.0.1",
      "fd00::1",
      "fe80::1%en0",
      "64:ff9b::a00:1",
      "2002:7f00:1::",
      "localhost",
      "",
    ]) {
      expect(isInternalAddress(address), address).toBe(true);
    }
    for (const address of ["8.8.8.8", "2606:4700:4700::1111"]) {
      expect(isInternalAddress(address), address).toBe(false);
    }
  });

  it("nothing but https on its own port, without a login in it", async () => {
    for (const address of [
      "http://example.com/",
      "https://example.com:8443/",
      "https://user:pass@example.com/",
      "https://127.0.0.1/",
      "https://2130706433/",
      "https://0x7f.1/",
      "https://[::1]/",
      "https://[::ffff:10.0.0.1]/",
      "ftp://example.com/",
    ]) {
      await expect(postPublic(address, "{}", {}), address).rejects.toThrow(
        AddressRefused
      );
    }
  });

  it("a name that leads to an internal address is refused when connecting", async () => {
    const ask = () =>
      new Promise<Error | null>((resolve) =>
        publicLookup("example.com", {}, (error) => resolve(error))
      );
    answer.addresses = [{ address: "93.184.216.34", family: 4 }];
    expect(await ask()).toBeNull();
    // One of them is enough.
    answer.addresses = [
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.5", family: 4 },
    ];
    expect(await ask()).toBeInstanceOf(AddressRefused);
    answer.addresses = [];
    expect(await ask()).toBeInstanceOf(AddressRefused);
    // And so for the whole way.
    answer.addresses = [{ address: "169.254.169.254", family: 4 }];
    await expect(
      postPublic("https://example.com/hook", "{}", {})
    ).rejects.toThrow(AddressRefused);
  });
});

describe("keys and signatures", () => {
  const before = process.env.UPLOAD_TOKEN_SECRET;
  beforeEach(() => {
    process.env.UPLOAD_TOKEN_SECRET = "a-secret-only-for-tests";
  });
  afterEach(() => {
    if (before === undefined) delete process.env.UPLOAD_TOKEN_SECRET;
    else process.env.UPLOAD_TOKEN_SECRET = before;
  });
  const NOW = new Date("2027-03-01T09:00:00Z");
  const later = (seconds: number) => new Date(NOW.getTime() + seconds * 1000);

  it("each purpose and each new one has another secret", () => {
    const all = [
      hookSecret("in", "n1"),
      hookSecret("out", "n1"),
      hookSecret("address", "n1"),
      hookSecret("in", "n2"),
    ];
    expect(new Set(all).size).toBe(4);
    expect(hookSecret("in", "n1")).toBe(all[0]);
  });

  it("a signature counts for its text, its key and five minutes", () => {
    const signature = signatureFor("geheim", '{"a":1}', NOW);
    const right = (body: string, secret: string, now: Date) =>
      isSignatureRight(signature, secret, body, now);
    expect(right('{"a":1}', "geheim", later(60))).toBe(true);
    expect(right('{"a":2}', "geheim", later(60))).toBe(false);
    expect(right('{"a":1}', "anders", later(60))).toBe(false);
    expect(right('{"a":1}', "geheim", later(301))).toBe(false);
    expect(right('{"a":1}', "geheim", later(-301))).toBe(false);
    expect(isSignatureRight("unsinn", "geheim", "", NOW)).toBe(false);
  });

  it("who signs wrongly is not let in by the key", () => {
    const check = (headers: Record<string, string>) =>
      knowsSecret(new Headers(headers), "geheim", "{}", NOW);
    expect(check({})).toBe(false);
    expect(check({ [HOOK_HEADERS.key]: "geheim" })).toBe(true);
    expect(check({ authorization: "Bearer geheim" })).toBe(true);
    expect(check({ [HOOK_HEADERS.key]: "geheim2" })).toBe(false);
    expect(
      check({
        [HOOK_HEADERS.key]: "geheim",
        [HOOK_HEADERS.signature]: "t=1,v1=00",
      })
    ).toBe(false);
  });

  it("takes only plain values from where they were said to be", () => {
    const body = { lead: { quelle: " Messe\u0007 ", zahl: 3, mehr: { a: 1 } } };
    expect(valueAt(body, "lead.quelle")).toBe("Messe");
    expect(valueAt(body, "lead.zahl")).toBe("3");
    expect(valueAt(body, "lead.mehr")).toBe("");
    expect(valueAt(body, "lead.constructor.name")).toBe("");
    expect(valueAt(body, "__proto__.x")).toBe("");
    expect(valueAt(null, "a")).toBe("");
    expect(valueAt({ a: "x".repeat(900) }, "a")).toHaveLength(500);
    expect(
      inputsFrom(
        { inputs: [{ key: "q", name: "Quelle", from: "lead.quelle" }] },
        body
      )
    ).toEqual({ q: "Messe" });
  });
});
