import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../platform/companyContext", async (load) =>
  (
    await import("../../platform/__tests__/operatorByDefault")
  ).operatorByDefault(load)
);
vi.hoisted(() => {
  process.env.BUNNY_UPLOAD_ENDPOINT = "https://upload.example.com";
});

import {
  fetchStoredFile,
  privateZone,
  readStoredFile,
  signedFileUrl,
  storeSubmitFile,
} from "../storedFiles";
import { isPathOfSubmit } from "../submitFiles";
import { verifyUploadToken } from "../uploadToken";

const SUBMIT = "0123456789abcdef01234567";
const PATH = `/user-upload/dashboard/${SUBMIT}/a.pdf`;
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock
    .mockReset()
    .mockResolvedValue(
      new Response("bytes", { headers: { "content-type": "application/pdf" } })
    );
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubEnv("BUNNY_PULL_HOSTNAME", "open.example.com");
  vi.stubEnv("BUNNY_PRIVATE_HOSTNAME", "");
  vi.stubEnv("BUNNY_PRIVATE_TOKEN_KEY", "");
  vi.stubEnv("UPLOAD_TOKEN_SECRET", "secret");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("signs only when zone and key are both set", async () => {
  expect(privateZone({ BUNNY_PRIVATE_HOSTNAME: "p.example.com" })).toBeNull();
  expect(privateZone({ BUNNY_PRIVATE_TOKEN_KEY: "k" })).toBeNull();
  const env = {
    BUNNY_PRIVATE_HOSTNAME: "p.example.com/",
    BUNNY_PRIVATE_TOKEN_KEY: "k",
  };
  expect(privateZone(env)).toEqual({
    baseUrl: "https://p.example.com",
    key: "k",
  });
  expect(await signedFileUrl(PATH, { env: {} })).toBeNull();
  const url = await signedFileUrl(PATH, { env, now: new Date(1_000_000) });
  expect(new URL(url!).searchParams.get("expires")).toBe("1300");
});

describe("fetchStoredFile", () => {
  it("reads from the open zone until the private one is set up", async () => {
    await fetchStoredFile(PATH, { range: "bytes=0-9" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`https://open.example.com${PATH}`);
    expect(init.headers.Range).toBe("bytes=0-9");

    vi.stubEnv("BUNNY_PRIVATE_HOSTNAME", "p.example.com");
    vi.stubEnv("BUNNY_PRIVATE_TOKEN_KEY", "k");
    await fetchStoredFile(PATH);
    expect(fetchMock.mock.calls[1][0]).toMatch(
      /^https:\/\/p\.example\.com\/user-upload\/.*token=HS256-/
    );
  });

  it("only reads files of Anfragen", async () => {
    await expect(fetchStoredFile("/frontend/logo.svg")).rejects.toThrow();
    await expect(fetchStoredFile("/user-upload/../x/y")).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

it("readStoredFile gives the bytes or throws", async () => {
  const file = await readStoredFile(PATH);
  expect(file.bytes.toString()).toBe("bytes");
  expect(file.contentType).toBe("application/pdf");
  fetchMock.mockResolvedValue(new Response("", { status: 404 }));
  await expect(readStoredFile(PATH)).rejects.toThrow("404");
});

it("storeSubmitFile uploads with a token for exactly this file", async () => {
  const file = await storeSubmitFile({
    submitId: SUBMIT,
    filename: "Übersicht 1.pdf",
    contentType: "application/pdf",
    bytes: new Uint8Array([1, 2, 3]),
  });
  expect(isPathOfSubmit(file.filePath, SUBMIT)).toBe(true);
  expect(file).toMatchObject({
    name: "Übersicht 1.pdf",
    size: 3,
    type: "application/pdf",
    status: "uploaded",
  });
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe(`https://upload.example.com${file.filePath}`);
  expect(
    await verifyUploadToken(init.headers["X-Upload-Token"], "secret")
  ).toMatchObject({ path: file.filePath.slice(1), maxBytes: 3 });

  fetchMock.mockResolvedValue(new Response("", { status: 502 }));
  await expect(
    storeSubmitFile({
      submitId: SUBMIT,
      filename: "a.pdf",
      contentType: "application/pdf",
      bytes: new Uint8Array(1),
    })
  ).rejects.toThrow("502");
});
