import { describe, expect, it } from "vitest";
import {
  clerkOrigin,
  contentPolicy,
  readPolicyReport,
  setContentPolicy,
} from "../contentPolicy";

const key = (host: string) => `pk_live_${btoa(`${host}$`)}`;
/** The sources of one rule. */
const of = (policy: string, rule: string) =>
  policy
    .split("; ")
    .find((part) => part.startsWith(`${rule} `))
    ?.split(" ")
    .slice(1);

const live = contentPolicy({
  host: "synergie.cc",
  clerkKey: key("clerk.synergie.cc"),
  origins: {
    upload: "https://upload.example.com/",
    files: ["dateien.example.com", undefined, "  "],
    consent: "https://consent.example.com/api",
  },
});

describe("what pages may load", () => {
  it("names the services the platform uses", () => {
    expect(of(live, "script-src")).toEqual(
      expect.arrayContaining([
        "https://clerk.synergie.cc",
        "https://challenges.cloudflare.com",
        "https://www.googletagmanager.com",
      ])
    );
    expect(of(live, "connect-src")).toEqual(
      expect.arrayContaining([
        "https://upload.example.com",
        "https://dateien.example.com",
        "https://consent.example.com",
        "https://*.b-cdn.net",
      ])
    );
    // Videos in the description of a step.
    expect(of(live, "frame-src")).toContain("https://www.youtube-nocookie.com");
    // The map and the pictures of Clerk.
    expect(of(live, "img-src")).toContain("https:");
  });

  it("runs scripts only from there", () => {
    expect(of(live, "script-src")).not.toContain("https:");
    expect(live).not.toContain("unsafe-eval");
    expect(live).not.toContain("ws:");
    expect(live).not.toContain("vercel.live");
    expect(of(live, "object-src")).toEqual(["'none'"]);
  });

  it("works without any setting", () => {
    const bare = contentPolicy({ host: "localhost:3000", origins: {} });
    expect(of(bare, "connect-src")).toContain("https://upload.synergie.cc");
    expect(bare).not.toMatch(/undefined|null|false| {2}|clerk\.localhost/);
  });

  it("knows Clerk under the own domain of a company", () => {
    const own = contentPolicy({ host: "portal.holz.example", origins: {} });
    expect(of(own, "script-src")).toContain(
      "https://clerk.portal.holz.example"
    );
  });

  it("allows more only while developing and in previews", () => {
    const open = contentPolicy({
      host: "localhost:3000",
      origins: {},
      isDevelopment: true,
      isPreview: true,
    });
    expect(of(open, "script-src")).toEqual(
      expect.arrayContaining(["'unsafe-eval'", "https://vercel.live"])
    );
  });

  it("reads the address of Clerk from the public key", () => {
    expect(clerkOrigin(key("clerk.synergie.cc"))).toBe(
      "https://clerk.synergie.cc"
    );
    for (const wrong of [undefined, "", "pk_live_%%%", key("a b; c")]) {
      expect(clerkOrigin(wrong)).toBeNull();
    }
  });
});

describe("the header", () => {
  const FRAMES = "frame-ancestors 'self' https://www.holz.example";
  it("only reports until it is switched on; who may show the page always counts", () => {
    const headers = new Headers();
    setContentPolicy(headers, FRAMES, "script-src 'self'", false);
    expect(headers.get("Content-Security-Policy")).toBe(FRAMES);
    expect(headers.get("Content-Security-Policy-Report-Only")).toBe(
      "script-src 'self'"
    );
  });

  it("then counts as one", () => {
    const headers = new Headers();
    setContentPolicy(headers, FRAMES, "script-src 'self'", true);
    expect(headers.get("Content-Security-Policy")).toBe(
      `script-src 'self'; ${FRAMES}`
    );
    expect(headers.has("Content-Security-Policy-Report-Only")).toBe(false);
  });
});

describe("what browsers report", () => {
  const report = (blocked: unknown, more: object = {}) =>
    JSON.stringify({
      "csp-report": {
        "document-uri": "https://synergie.cc/dashboard/submits/abc?name=x",
        "effective-directive": "script-src-elem",
        "blocked-uri": blocked,
        ...more,
      },
    });

  it("keeps the rule and the host, nothing of the page", () => {
    expect(readPolicyReport(report("https://a.example/b?c=d"))).toBe(
      "script-src-elem https://a.example"
    );
    expect(readPolicyReport(report("inline"))).toBe("script-src-elem inline");
  });

  it("drops everything else", () => {
    for (const text of [
      "",
      "{",
      "null",
      "[]",
      "{}",
      report("chrome-extension://abc/x.js"),
      report("ein Satz"),
      report(5),
      report("https://a.example", { "effective-directive": "<b>" }),
      report(`https://${"a".repeat(200)}.example`),
    ]) {
      expect(readPolicyReport(text), text.slice(0, 40)).toBeNull();
    }
  });
});
