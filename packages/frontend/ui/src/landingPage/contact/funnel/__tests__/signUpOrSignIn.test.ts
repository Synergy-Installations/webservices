import { describe, it, expect, vi } from "vitest";
import { isEmailTakenError, signUpOrSignIn } from "../signUpOrSignIn";

/** Shape of the errors Clerk's sign-up and sign-in calls throw. */
const clerkError = (...codes: string[]) =>
  Object.assign(new Error("Clerk API error"), {
    errors: codes.map((code) => ({ code, message: code })),
  });

describe("isEmailTakenError", () => {
  it("recognises Clerk's answer for an address with an account", () => {
    expect(isEmailTakenError(clerkError("form_identifier_exists"))).toBe(true);
    expect(
      isEmailTakenError(
        clerkError("form_param_nil", "form_identifier_exists"),
      ),
    ).toBe(true);
  });

  it("ignores every other error", () => {
    expect(isEmailTakenError(clerkError("form_param_format_invalid"))).toBe(
      false,
    );
    expect(isEmailTakenError(clerkError("form_identifier_not_found"))).toBe(
      false,
    );
    expect(isEmailTakenError(new Error("form_identifier_exists"))).toBe(false);
    expect(isEmailTakenError({ errors: "form_identifier_exists" })).toBe(false);
    expect(isEmailTakenError({ errors: [null] })).toBe(false);
    expect(isEmailTakenError("form_identifier_exists")).toBe(false);
    expect(isEmailTakenError(null)).toBe(false);
    expect(isEmailTakenError(undefined)).toBe(false);
  });
});

describe("signUpOrSignIn", () => {
  it("signs up a new address and never tries to sign in", async () => {
    const signUp = vi.fn().mockResolvedValue("verifying");
    const signIn = vi.fn().mockResolvedValue("verifying");

    await expect(signUpOrSignIn(signUp, signIn)).resolves.toBe("verifying");
    expect(signUp).toHaveBeenCalledOnce();
    expect(signIn).not.toHaveBeenCalled();
  });

  it("signs in when Clerk says the address already has an account", async () => {
    const signUp = vi
      .fn()
      .mockRejectedValue(clerkError("form_identifier_exists"));
    const signIn = vi.fn().mockResolvedValue("signed-in");

    await expect(signUpOrSignIn(signUp, signIn)).resolves.toBe("signed-in");
    expect(signIn).toHaveBeenCalledOnce();
  });

  it("passes other sign-up errors on without signing in", async () => {
    const invalid = clerkError("form_param_format_invalid");
    const signUp = vi.fn().mockRejectedValue(invalid);
    const signIn = vi.fn();

    await expect(signUpOrSignIn(signUp, signIn)).rejects.toBe(invalid);
    await expect(
      signUpOrSignIn(vi.fn().mockRejectedValue(new Error("offline")), signIn),
    ).rejects.toThrow("offline");
    expect(signIn).not.toHaveBeenCalled();
  });

  it("passes sign-in errors on", async () => {
    const signUp = vi
      .fn()
      .mockRejectedValue(clerkError("form_identifier_exists"));
    const signIn = vi.fn().mockRejectedValue(new Error("no email code"));

    await expect(signUpOrSignIn(signUp, signIn)).rejects.toThrow(
      "no email code",
    );
  });
});
