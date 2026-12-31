import { describe, expect, it } from "vitest";
import {
  allowedOrigins,
  framePolicy,
  iframeCode,
  NO_FRAMES,
  scriptCode,
  websiteOrigin,
} from "../embed";

describe("websites that may show a questionnaire", () => {
  it("reads what people type", () => {
    expect(websiteOrigin("www.Example.com/kontakt")).toBe(
      "https://www.example.com"
    );
    expect(websiteOrigin("http://example.com")).toBe("https://example.com");
  });

  it.each([
    "",
    "*",
    "https://*.example.com",
    "localhost",
    "https://example.com:8443",
    "https://user:pass@example.com",
    "javascript:alert(1)",
    "https://exa mple.com",
    "example.com; script-src *",
    "127.0.0.1",
  ])("refuses %j", (value) => {
    expect(websiteOrigin(value)).toBeNull();
  });

  it("only takes what the company has listed", () => {
    expect(
      allowedOrigins(
        ["https://example.com", "https://fremd.example"],
        ["https://example.com"]
      )
    ).toEqual(["https://example.com", "https://www.example.com"]);
    expect(allowedOrigins([], ["https://example.com"])).toEqual([]);
  });

  it("without one nobody but ourselves", () => {
    expect(framePolicy([])).toBe("frame-ancestors 'self'");
    expect(NO_FRAMES).toBe("frame-ancestors 'self'");
  });
});

describe("the code to copy", () => {
  const address = "https://holz.synergie.cc/f/holz/anfrage/einbetten";

  it("cannot be broken out of by a title", () => {
    expect(iframeCode(address, '"><script>')).not.toContain("<script>");
  });

  it("only listens to its own frame and address", () => {
    const code = scriptCode(address, "Anfrage", "anfrage");
    expect(code).toContain('event.origin !== "https://holz.synergie.cc"');
    expect(code).toContain("event.source !== frame.contentWindow");
  });
});
