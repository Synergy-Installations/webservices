import { afterEach, describe, expect, it, vi } from "vitest";
import { buildUploadPath } from "../bunny";
import { isFunnelUploadPath, ownFileUrl } from "../ownFiles";

const SESSION = "project-files-llm-extraction-upload-ab1c2";

afterEach(() => vi.unstubAllEnvs());

describe("isFunnelUploadPath", () => {
  it("accepts what buildUploadPath creates for the same session", () => {
    for (const filename of ["Plan Dach (2).pdf", "Übersicht.eml", "a"]) {
      const path = buildUploadPath({ funnelSessionId: SESSION, filename });
      expect(isFunnelUploadPath(path, SESSION)).toBe(true);
      expect(isFunnelUploadPath(path, `${SESSION}x`)).toBe(false);
    }
  });

  it.each([
    "",
    `funnel-uploads/${SESSION}/`,
    `funnel-uploads/${SESSION}/..`,
    `funnel-uploads/${SESSION}/../other/file.pdf`,
    `funnel-uploads/${SESSION}/sub/file.pdf`,
    `funnel-uploads/${SESSION}/file.pdf?x=1`,
    `funnel-uploads/${SESSION}/%2e%2e`,
    `/funnel-uploads/${SESSION}/file.pdf`,
    `user-upload/${SESSION}/file.pdf`,
    `https://example.com/funnel-uploads/${SESSION}/file.pdf`,
  ])("rejects %s", (path) => {
    expect(isFunnelUploadPath(path, SESSION)).toBe(false);
  });

  it("rejects a session id that contains a path", () => {
    expect(
      isFunnelUploadPath("funnel-uploads/one/two-three/a.pdf", "one/two-three")
    ).toBe(false);
  });
});

describe("ownFileUrl", () => {
  const host = "https://synergy-webservices-assets.b-cdn.net";

  it("accepts links to our own storage", () => {
    expect(ownFileUrl(`${host}/user-upload/a%20b.pdf`)).toBe(
      `${host}/user-upload/a%20b.pdf`
    );
    vi.stubEnv("BUNNY_PULL_HOSTNAME", "files.example.com");
    expect(ownFileUrl("https://files.example.com/a.pdf")).toBe(
      "https://files.example.com/a.pdf"
    );
  });

  it("repairs the links of the contact form", () => {
    expect(ownFileUrl(`${host}./user-upload/Plan 1.pdf`)).toBe(
      `${host}/user-upload/Plan%201.pdf`
    );
  });

  it.each([
    "",
    "javascript:alert(1)",
    "http://synergy-webservices-assets.b-cdn.net/a.pdf",
    "https://example.com/a.pdf",
    "https://synergy-webservices-assets.b-cdn.net.example.com/a.pdf",
    "https://synergy-webservices-assets.b-cdn.net@example.com/a.pdf",
    "https://synergy-webservices-assets.b-cdn.net:8443/a.pdf",
  ])("rejects %s", (link) => {
    expect(ownFileUrl(link)).toBeNull();
  });
});
