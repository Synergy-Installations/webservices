import { describe, expect, it } from "vitest";
import { parseRequests } from "@com.synergy/frontend-backend-dashboard/requests/request";
import type { RequestSuggestion } from "@com.synergy/frontend-backend-dashboard/requests/suggestions";
import { emptyRequest, requestsToAsk } from "../askDraft";
import { brightnessOf, photoProblem } from "../photoLook";

describe("what goes out of „Etwas anfordern“", () => {
  const suggestion = (key: string): RequestSuggestion => ({
    key,
    request: {
      kind: "photo",
      title: `Foto ${key}`,
      hint: "",
      picture: "",
      isRequired: true,
      to: "customer",
      originKey: key,
    },
    services: [],
    phase: "Planung",
    known: null,
  });
  const ask = (more: Partial<Parameters<typeof requestsToAsk>[0]>) =>
    requestsToAsk({
      suggestions: [suggestion("a"), suggestion("b")],
      picked: [],
      own: [],
      dueDate: "",
      clientId: "w",
      ...more,
    });

  it("is what was ticked and what was written", () => {
    const own = {
      ...emptyRequest("w-o0"),
      kind: "choice" as const,
      title: "Farbe?",
      options: "rot\n\n blau ",
      toUserId: "left over",
    };
    const requests = ask({ picked: ["b"], own: [own], dueDate: "2027-02-01" });
    expect(requests).toMatchObject([
      { title: "Foto b", originKey: "b", dueDate: "2027-02-01" },
      { title: "Farbe?", options: ["rot", "blau"], toUserId: null },
    ]);
    expect(parseRequests(requests, "2027-01-12")).toHaveProperty("value");
  });

  it("has its own id for each thing, the same with a second click", () => {
    const ids = () =>
      ask({ picked: ["a", "b"], own: [emptyRequest("w-o0")] }).map(
        ({ clientId }) => clientId
      );
    expect(new Set(ids()).size).toBe(3);
    expect(ids()).toEqual(ids());
  });
});

describe("what the program sees on a photo", () => {
  const good = { width: 2000, height: 1500, brightness: 120 };

  it("is a hint only if something stands out", () => {
    expect(photoProblem(good)).toBeNull();
    expect(photoProblem({ ...good, height: 400 })).toMatch(/klein/);
    expect(photoProblem({ ...good, brightness: 10 })).toMatch(/dunkel/);
    expect(photoProblem({ ...good, brightness: 250 })).toMatch(/hell/);
  });

  it("measures how bright it is", () => {
    expect(brightnessOf([0, 0, 0, 255, 255, 255, 255, 255])).toBeCloseTo(127.5);
    expect(brightnessOf([])).toBe(0);
  });
});
