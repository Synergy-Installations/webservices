import { describe, expect, it } from "vitest";
import {
  EMPTY_PV_PLAN,
  newPvArea,
  type PvArea,
} from "@com.synergy/frontend-backend-dashboard/pvPlan";
import { polygonAreaM2 } from "@com.synergy/frontend-backend-dashboard/pvRoofGeometry";
import german from "../../../../shared/internationalization/messages/at-AT.json";
import english from "../../../../shared/internationalization/messages/en.json";
import { missingIn } from "../steps";

/** So many metres to the east and north of a place in Austria. */
const corner = (x: number, y: number): [number, number] => [
  48 + y / 111_320,
  16 + x / 74_500,
];
const drawn = (...corners: [number, number][]): Partial<PvArea> => {
  const polygon = corners.map(([x, y]) => corner(x, y));
  return { polygon, areaM2: Math.round(polygonAreaM2(polygon)) };
};
const SQUARE = drawn([0, 0], [10, 0], [10, 8], [0, 8]);
/** Like an hourglass, one half larger than the other. */
const CROSSED = drawn([0, 0], [12, 9], [12, 0], [0, 5]);

const roofWith = (...areas: Partial<PvArea>[]) =>
  missingIn("roof", {
    ...EMPTY_PV_PLAN,
    areas: areas.map((changes, index) => ({
      ...newPvArea(`area-${index}`),
      ...changes,
    })),
  });

describe("what the roof still needs", () => {
  it("a size", () => {
    expect(roofWith({})).toBe("roof.missing");
    expect(roofWith({ ...SQUARE, active: false })).toBe("roof.allOff");
    expect(roofWith(SQUARE)).toBeNull();
  });

  it("a drawing whose lines do not cross, also next to a good one", () => {
    expect(CROSSED.areaM2).toBeGreaterThan(0);
    expect(roofWith(SQUARE, CROSSED)).toBe("roof.crossing");
    expect(roofWith(SQUARE, { ...CROSSED, active: false })).toBeNull();
    // Counted or typed in instead.
    expect(roofWith({ ...CROSSED, mode: "modules", moduleCount: 20 })).toBe(
      null
    );
    expect(roofWith({ ...CROSSED, areaM2: 90 })).toBeNull();
  });

  it("every hint is there in both languages", () => {
    for (const messages of [german, english] as any[]) {
      const roof = JSON.stringify(messages.LandingPage);
      for (const key of ["crossing", "crossed", "missing", "allOff"]) {
        expect(roof).toContain(`"${key}":`);
      }
    }
  });
});
