import { describe, expect, it } from "vitest";
import { VisitorError, errorText, serverMessage } from "../serverMessage";

describe("serverMessage", () => {
  it("reads the sentence and leaves the body readable", async () => {
    const response = Response.json({ message: "Später" }, { status: 429 });
    expect(await serverMessage(response)).toBe("Später");
    expect(await response.text()).toContain("Später");
  });

  it("returns null for any other answer", async () => {
    expect(await serverMessage(new Response("Bad gateway"))).toBeNull();
    expect(await serverMessage(Response.json({ error: "x" }))).toBeNull();
    expect(await serverMessage(Response.json({ message: 5 }))).toBeNull();
  });
});

describe("errorText", () => {
  it("shows a visitor error without the technical prefix", () => {
    expect(errorText(new VisitorError("Später"))).toBe("Später");
    expect(errorText(new Error("x"))).toBe("Error: x");
  });
});
