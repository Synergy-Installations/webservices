import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../db/utils/mongodb", () => ({ dbConnect: async () => {} }));

import { useMemoryDb } from "../../calendar/__tests__/memoryDb";
import AppLoginCode from "../../db/models/appLoginCode";
import { fitsChallenge, isLoginSecret, loginHash } from "../loginCode";
import { createLoginCode, takeLoginCode } from "../loginCodes";

const db = useMemoryDb([AppLoginCode]);
const verifier = "a".repeat(43);
const challenge = loginHash(verifier);
const clerkUserId = "user_example";

beforeEach(() => db.clear());

describe("the secret of the app", () => {
  it("fits its challenge as RFC 7636 describes it", () => {
    // Example from appendix B of the RFC.
    const secret = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    expect(
      fitsChallenge(secret, "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
    ).toBe(true);
    expect(fitsChallenge(secret, challenge)).toBe(false);
    expect(fitsChallenge(secret, "")).toBe(false);
  });

  it("is refused in any other form", () => {
    expect(isLoginSecret(verifier)).toBe(true);
    for (const wrong of [null, 5, "", "kurz", verifier + "a", { $ne: "" }]) {
      expect(isLoginSecret(wrong)).toBe(false);
    }
  });
});

describe("a sign-in code", () => {
  it("is stored only as a hash and is worth the account once", async () => {
    const code = await createLoginCode({ clerkUserId, challenge });
    expect(isLoginSecret(code)).toBe(true);
    expect(JSON.stringify(db.all(AppLoginCode))).not.toContain(code);

    expect(await takeLoginCode({ code, verifier })).toBe(clerkUserId);
    expect(await takeLoginCode({ code, verifier })).toBeNull();
  });

  it("is lost after a try with another secret", async () => {
    const code = await createLoginCode({ clerkUserId, challenge });
    expect(await takeLoginCode({ code, verifier: "b".repeat(43) })).toBeNull();
    expect(await takeLoginCode({ code, verifier })).toBeNull();
  });

  it("works for two minutes, not longer", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const late = await createLoginCode({ clerkUserId, challenge });
      const inTime = await createLoginCode({ clerkUserId, challenge });
      vi.setSystemTime(Date.now() + 119_000);
      expect(await takeLoginCode({ code: inTime, verifier })).toBe(clerkUserId);
      vi.setSystemTime(Date.now() + 2_000);
      expect(await takeLoginCode({ code: late, verifier })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("goes to only one of two who ask at the same moment", async () => {
    const code = await createLoginCode({ clerkUserId, challenge });
    const answers = await Promise.all([
      takeLoginCode({ code, verifier }),
      takeLoginCode({ code, verifier }),
    ]);
    expect(answers.filter(Boolean)).toEqual([clerkUserId]);
  });
});
