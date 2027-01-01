import { describe, expect, it } from "vitest";
import { resultLink } from "../resultLink";

const ID = "0123456789abcdef01234567";
const after = (path: string, data: unknown = null, method = "POST") =>
  resultLink(
    { method: method as "POST", path: `/api/dashboard/${path}` },
    data
  );

describe("where a card leads to", () => {
  it.each([
    ["submits/manual", { _id: ID }, `/dashboard/submits/${ID}`],
    ["questionnaires", { id: ID }, `/dashboard/frageboegen/${ID}`],
    [`submits/${ID}/offers/draft`, null, `/dashboard/submits/${ID}/angebot`],
    [`submits/${ID}/invoices`, null, `/dashboard/submits/${ID}/abschluss`],
    [
      `submits/${ID}/signatures/acceptances`,
      null,
      `/dashboard/submits/${ID}/unterlagen`,
    ],
    [
      `submits/${ID}/papers/${ID}/draft`,
      null,
      `/dashboard/submits/${ID}/unterlagen`,
    ],
    [
      "subscription/change",
      { url: "https://pay.example.com/1" },
      "https://pay.example.com/1",
    ],
    [`imports/${ID}`, null, `/dashboard/einstellungen/importieren/${ID}`],
    [`imports/${ID}/undo`, null, `/dashboard/einstellungen/importieren/${ID}`],
  ])("%s", (path, data, href) => {
    expect(after(path, data)?.href).toBe(href);
  });

  it("is nowhere if nothing new was made, or what came back is odd", () => {
    expect(after(`submits/${ID}`, null, "DELETE")).toBeNull();
    expect(after(`submits/${ID}/work-times`)).toBeNull();
    expect(after("submits/manual", { _id: "../betreiber" })).toBeNull();
    expect(after("subscription/change", { url: null })).toBeNull();
    expect(
      after("subscription/change", { url: "javascript:alert(1)" })
    ).toBeNull();
  });
});
