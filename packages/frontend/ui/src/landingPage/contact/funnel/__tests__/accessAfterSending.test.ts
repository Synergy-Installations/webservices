import { expect, it } from "vitest";
import { accessAfterSending } from "../accessAfterSending";

it("opens the dashboard for the own address", () => {
  expect(accessAfterSending(["a@x.at", "Buero@x.at"], " buero@X.at ")).toBe(
    "dashboard"
  );
});

it("keeps the login when another address is entered", () => {
  expect(accessAfterSending(["buero@x.at"], "kunde@x.at")).toBe("stay");
  expect(accessAfterSending([], "kunde@x.at")).toBe("stay");
});

it("sends a code only to visitors without a login", () => {
  expect(accessAfterSending(null, "kunde@x.at")).toBe("login");
});
