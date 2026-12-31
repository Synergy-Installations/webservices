import { afterEach, describe, expect, it, vi } from "vitest";
import { buildUploadPath } from "../bunny";
import { OPERATOR_ID } from "../../platform/tenant";
import { isFunnelUploadPath } from "../ownFiles";

const SESSION = "project-files-llm-extraction-upload-ab1c2";

afterEach(() => vi.unstubAllEnvs());

describe("isFunnelUploadPath", () => {
  it("accepts what buildUploadPath creates for the same session", () => {
    for (const filename of ["Plan Dach (2).pdf", "Übersicht.eml", "a"]) {
      const path = buildUploadPath({
        companyId: OPERATOR_ID,
        funnelSessionId: SESSION,
        filename,
      });
      expect(isFunnelUploadPath(path, SESSION, OPERATOR_ID)).toBe(true);
      expect(isFunnelUploadPath(path, `${SESSION}x`, OPERATOR_ID)).toBe(false);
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
    expect(isFunnelUploadPath(path, SESSION, OPERATOR_ID)).toBe(false);
  });

  it("rejects a session id that contains a path", () => {
    expect(
      isFunnelUploadPath(
        "funnel-uploads/one/two-three/a.pdf",
        "one/two-three",
        OPERATOR_ID
      )
    ).toBe(false);
  });
});
