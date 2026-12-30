import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { encodeStoragePath, signFileUrl } from "../signedUrl";

const base = { baseUrl: "https://private.example.net", key: "test-key" };

describe("signFileUrl", () => {
  it("signs path and expiry the way Bunny checks them", async () => {
    const url = new URL(
      await signFileUrl({
        ...base,
        path: "/user-upload/dashboard/a/plan.pdf",
        expires: 1_800_000_000,
      })
    );
    expect(url.origin).toBe("https://private.example.net");
    expect(url.pathname).toBe("/user-upload/dashboard/a/plan.pdf");
    expect(url.searchParams.get("expires")).toBe("1800000000");
    expect(url.searchParams.get("token")).toBe(
      `HS256-${createHmac("sha256", "test-key")
        .update("/user-upload/dashboard/a/plan.pdf1800000000")
        .digest("base64url")}`
    );
    expect(url.href).not.toContain("test-key");
  });

  it("gives every file, time and key its own token", async () => {
    const token = async (change: Partial<Parameters<typeof signFileUrl>[0]>) =>
      new URL(
        await signFileUrl({ ...base, path: "/a.pdf", expires: 100, ...change })
      ).searchParams.get("token");
    const tokens = await Promise.all([
      token({}),
      token({ path: "/b.pdf" }),
      token({ expires: 101 }),
      token({ key: "other" }),
    ]);
    expect(new Set(tokens).size).toBe(4);
    expect(await token({})).toBe(tokens[0]);
  });

  it("signs old names with spaces and umlauts as they are requested", async () => {
    const url = new URL(
      await signFileUrl({ ...base, path: "/x/Foto Süd 1.jpg", expires: 1 })
    );
    expect(url.pathname).toBe("/x/Foto%20S%C3%BCd%201.jpg");
    expect(url.searchParams.get("token")).toBe(
      `HS256-${createHmac("sha256", "test-key")
        .update("/x/Foto%20S%C3%BCd%201.jpg1")
        .digest("base64url")}`
    );
  });
});

it("encodeStoragePath keeps the folders", () => {
  expect(encodeStoragePath("a/b c/d#1?.pdf")).toBe("/a/b%20c/d%231%3F.pdf");
});
