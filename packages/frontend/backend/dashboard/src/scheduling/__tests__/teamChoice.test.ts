import { describe, it, expect } from "vitest";
import { parseTeamIds, placementsForStart } from "../availability";
import { DEFAULT_MONTAGE_CONFIG } from "../config";

const A = "6ac379f064b49b0ec72df5e1";
const B = "6ac379f064b49b0ec72df5e2";

describe("parseTeamIds", () => {
  it("empty input means automatic choice", () => {
    expect(parseTeamIds(undefined)).toBeUndefined();
    expect(parseTeamIds("")).toBeUndefined();
    expect(parseTeamIds([])).toBeUndefined();
  });

  it("accepts arrays and comma lists of 1–2 ids", () => {
    expect(parseTeamIds([A])).toEqual([A]);
    expect(parseTeamIds(`${A},${B}`)).toEqual([A, B]);
  });

  it("rejects invalid ids, duplicates and more than two teams", () => {
    expect(() => parseTeamIds(["nope"])).toThrow("INVALID_TEAMS");
    expect(() => parseTeamIds([A, A])).toThrow("INVALID_TEAMS");
    expect(() => parseTeamIds([A, B, "6ac379f064b49b0ec72df5e3"])).toThrow(
      "INVALID_TEAMS"
    );
  });
});

describe("placementsForStart with an explicit team", () => {
  it("only places the chosen team, even if another one is free earlier", () => {
    // Mon 2026-12-07; team A busy Tue → its 2-day job becomes Mon + Wed.
    const busy = new Set([`${A}|2026-12-08`]);
    const onlyA = placementsForStart(
      "2026-12-07",
      2,
      [{ _id: A }],
      busy,
      DEFAULT_MONTAGE_CONFIG
    );
    expect(onlyA).toEqual([
      {
        teamId: A,
        workingDays: ["2026-12-07", "2026-12-09"],
        endDate: "2026-12-09",
      },
    ]);
  });

  it("no placement when the chosen team is busy on the start day", () => {
    const busy = new Set([`${A}|2026-12-07`]);
    expect(
      placementsForStart(
        "2026-12-07",
        2,
        [{ _id: A }],
        busy,
        DEFAULT_MONTAGE_CONFIG
      )
    ).toEqual([]);
  });
});
