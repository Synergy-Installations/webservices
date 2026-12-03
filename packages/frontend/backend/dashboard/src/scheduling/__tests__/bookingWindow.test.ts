import { describe, it, expect } from "vitest";
import { assertInBookingWindow } from "../booking";
import { earliestStart } from "../availability";
import { DEFAULT_MONTAGE_CONFIG as cfg } from "../config";
import { addDays, isWorkingDay, nextWorkingDay, todayKey } from "../dates";

const earliest = nextWorkingDay(earliestStart([], cfg), cfg);
const nextNonWorking = (from: string) => {
  let k = from;
  while (isWorkingDay(k, cfg)) k = addDays(k, 1);
  return k;
};

describe("assertInBookingWindow (public funnel bookings)", () => {
  it("accepts the earliest allowed working day", () => {
    expect(() => assertInBookingWindow(earliest, [], cfg)).not.toThrow();
  });

  it("rejects days inside the lead time", () => {
    expect(() =>
      assertInBookingWindow(addDays(todayKey(), 1), [], cfg)
    ).toThrow("OUTSIDE_WINDOW");
  });

  it("heavy components push the earliest day further out", () => {
    // Base lead time is fine without, but too early with a Speicher.
    expect(() => assertInBookingWindow(earliest, ["Speicher"], cfg)).toThrow(
      "OUTSIDE_WINDOW"
    );
  });

  it("rejects weekends/holidays, dates beyond the horizon and garbage", () => {
    expect(() =>
      assertInBookingWindow(nextNonWorking(earliest), [], cfg)
    ).toThrow("OUTSIDE_WINDOW");
    expect(() =>
      assertInBookingWindow(addDays(todayKey(), cfg.horizonDays + 7), [], cfg)
    ).toThrow("OUTSIDE_WINDOW");
    expect(() => assertInBookingWindow("morgen", [], cfg)).toThrow(
      "OUTSIDE_WINDOW"
    );
  });
});
