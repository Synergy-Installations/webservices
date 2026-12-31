import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../db/utils/mongodb", () => ({ dbConnect: vi.fn() }));
import { runAsCompany } from "../../platform/companyContext";
import { OPERATOR_ID } from "../../platform/tenant";
import { buildUploadPath, buildUserUploadPath } from "../bunny";
import { companyRoot, isFileOfCompany, splitCompany } from "../companyFolder";
import { isFunnelUploadPath } from "../ownFiles";
import { fetchStoredFile, signedFileUrl } from "../storedFiles";
import {
  isContactFormPath,
  isCustomerFilePath,
  isPathOfSubmit,
} from "../submitFiles";

const HOLZ = "aaaaaaaaaaaaaaaaaaaaaaaa";
const DACH = "bbbbbbbbbbbbbbbbbbbbbbbb";
const SUBMIT = "0123456789abcdef01234567";
const SESSION = "session-12345678";

const file = (companyId: string, area = "dashboard") =>
  buildUserUploadPath({
    companyId,
    area: area as any,
    scopeKey: SUBMIT,
    filename: "a.pdf",
  });

describe("folders", () => {
  it("leaves the operator where its files always were", () => {
    expect(companyRoot("user-upload", OPERATOR_ID)).toBe("user-upload/");
    expect(file(OPERATOR_ID)).toMatch(/^user-upload\/dashboard\//);
  });

  it("puts other companies below the folders that are protected", () => {
    expect(file(HOLZ)).toMatch(
      new RegExp(`^user-upload/firma/${HOLZ}/dashboard/${SUBMIT}/`)
    );
    expect(isCustomerFilePath(file(HOLZ))).toBe(true);
  });

  it("knows whose file it is", () => {
    const old = `/user-upload/dashboard/${SUBMIT}/a.pdf`;
    expect(isFileOfCompany(old, OPERATOR_ID)).toBe(true);
    expect(isFileOfCompany(old, HOLZ)).toBe(false);
    expect(isFileOfCompany(`/${file(HOLZ)}`, HOLZ)).toBe(true);
    expect(isFileOfCompany(`/${file(HOLZ)}`, DACH)).toBe(false);
    expect(isFileOfCompany(`/${file(HOLZ)}`, OPERATOR_ID)).toBe(false);
  });

  it.each([
    "user-upload/firma",
    "user-upload/firma/",
    `user-upload/firma/${HOLZ}`,
    "user-upload/firma/../dashboard/x/a.pdf",
    "user-upload/firma/a_b/dashboard/x/a.pdf",
    "user-upload/firma/synergie/dashboard/x/a.pdf",
  ])("belongs to nobody: %s", (path) => {
    expect(splitCompany(path)).toBeNull();
    for (const id of [OPERATOR_ID, HOLZ]) {
      expect(isFileOfCompany(path, id)).toBe(false);
    }
  });

  it("refuses names that are no company id", () => {
    for (const id of ["", "..", "a/b", undefined as any]) {
      expect(() => companyRoot("user-upload", id)).toThrow();
    }
  });
});

it("the rules for files of an Anfrage hold below the folder of a company", () => {
  expect(isPathOfSubmit(`/${file(HOLZ)}`, SUBMIT)).toBe(true);
  expect(isPathOfSubmit(`/${file(HOLZ)}`, "f".repeat(24))).toBe(false);
  const contact = `/user-upload/firma/${HOLZ}/contact-form/x/a.pdf`;
  expect(isContactFormPath(contact)).toBe(true);
  expect(isContactFormPath(`/${file(HOLZ)}`)).toBe(false);
});

it("a questionnaire only takes files of its own company and session", () => {
  const path = buildUploadPath({
    companyId: HOLZ,
    funnelSessionId: SESSION,
    filename: "a.pdf",
  });
  expect(isFunnelUploadPath(path, SESSION, HOLZ)).toBe(true);
  expect(isFunnelUploadPath(path, SESSION, DACH)).toBe(false);
  expect(isFunnelUploadPath(path, SESSION, OPERATOR_ID)).toBe(false);
});

describe("opening", () => {
  const fetchMock = vi.fn(async () => new Response("bytes"));
  beforeEach(() => {
    fetchMock.mockClear();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("BUNNY_PULL_HOSTNAME", "open.example.com");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("never reads or signs a file of another company", async () => {
    const foreign = `/${file(HOLZ)}`;
    for (const companyId of [OPERATOR_ID, DACH]) {
      await expect(
        runAsCompany(companyId, () => fetchStoredFile(foreign))
      ).rejects.toThrow("another company");
      await expect(
        runAsCompany(companyId, () =>
          signedFileUrl(foreign, { expiresInSeconds: 60 } as any)
        )
      ).rejects.toThrow("another company");
    }
    expect(fetchMock).not.toHaveBeenCalled();
    await runAsCompany(HOLZ, () => fetchStoredFile(foreign));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
