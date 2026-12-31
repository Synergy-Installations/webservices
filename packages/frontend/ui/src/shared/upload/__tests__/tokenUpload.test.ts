import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { putFileWithGrant, requestUploadGrant } from "../tokenUpload";

const grant = {
  token: "t",
  uploadUrl: "https://upload.example.com",
  path: "fotos/1.jpg",
  contentType: "image/jpeg",
  expiresAt: 0,
};
const fetchMock = vi.fn();
const broken = () => Promise.reject(new TypeError("Failed to fetch"));

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Lets the pause before the second try pass. */
async function settle<T>(work: Promise<T>): Promise<T> {
  work.catch(() => {});
  await vi.advanceTimersByTimeAsync(2000);
  return work;
}

describe("uploading a file", () => {
  it("tries once more when the connection breaks", async () => {
    fetchMock
      .mockImplementationOnce(broken)
      .mockResolvedValueOnce(new Response(null, { status: 201 }));
    await settle(putFileWithGrant(grant, new Blob(["x"])));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    // The same file to the same place: nothing is there twice.
    expect(fetchMock.mock.calls[1]).toEqual(fetchMock.mock.calls[0]);
  });

  it("gives up after the second time", async () => {
    fetchMock.mockImplementation(broken);
    await expect(
      settle(putFileWithGrant(grant, new Blob(["x"])))
    ).rejects.toThrow("Failed to fetch");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("takes an answer of the server as final", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 503 }));
    await expect(settle(requestUploadGrant("/api/x", {}))).rejects.toThrow();
    await expect(
      settle(putFileWithGrant(grant, new Blob(["x"])))
    ).rejects.toThrow("upload 503");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
