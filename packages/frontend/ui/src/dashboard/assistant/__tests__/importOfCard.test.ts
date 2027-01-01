import { describe, expect, it } from "vitest";
import { importOfCard } from "../useImportHelp";

const ID = "0123456789abcdef01234567";
const of = (path: string, method: "POST" | "DELETE" | "PATCH" = "POST") =>
  importOfCard({ method, path: `/api/dashboard/${path}` });

describe("cards of an import that take their time", () => {
  it("are those that take it over or back", () => {
    expect(of(`imports/${ID}`)).toBe(ID);
    expect(of(`imports/${ID}/undo`)).toBe(ID);
  });

  it("are no others", () => {
    expect(of(`imports/${ID}/tables/f0t0`)).toBeNull();
    expect(of(`imports/${ID}`, "DELETE")).toBeNull();
    expect(of(`submits/${ID}`)).toBeNull();
  });
});
