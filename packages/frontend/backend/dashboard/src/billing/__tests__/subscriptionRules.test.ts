import { describe, expect, it } from "vitest";
import {
  addIntervals,
  isLocked,
  type Ledger,
  lockDate,
  moveOn,
  noticeFor,
  prorated,
  type SubscriptionTimes,
} from "../subscriptionRules";

const day = (text: string) => new Date(`${text}T10:00:00Z`);
const DAYS = {
  trialMailDays: 3,
  secondMailDays: 7,
  readOnlyDays: 14,
  readOnlyWarnDays: 3,
  freeDays: 0,
};
const NOTHING: SubscriptionTimes = {
  state: "none",
  freeSince: day("2027-01-01"),
  trialEndsAt: null,
  cancelAtPeriodEnd: false,
  pastDueSince: null,
  endedAt: null,
  extraTimeUntil: null,
};

describe("addIntervals", () => {
  it("comes back to the 31st after a short month", () => {
    const start = day("2027-01-31");
    expect(addIntervals(start, "month", 1)).toEqual(day("2027-02-28"));
    expect(addIntervals(start, "month", 2)).toEqual(day("2027-03-31"));
    expect(addIntervals(day("2028-02-29"), "year", 1)).toEqual(
      day("2029-02-28")
    );
  });
});

describe("read-only", () => {
  it("never without a plan, unless the operator wants it", () => {
    expect(lockDate(NOTHING, DAYS)).toBeNull();
    expect(lockDate(NOTHING, { ...DAYS, freeDays: 30 })).toEqual(
      day("2027-01-31")
    );
  });

  it("some days after a payment did not come, later if there is more time", () => {
    const late = {
      ...NOTHING,
      state: "pastDue" as const,
      pastDueSince: day("2027-01-01"),
    };
    expect(isLocked(late, DAYS, day("2027-01-14"))).toBe(false);
    expect(isLocked(late, DAYS, day("2027-01-15"))).toBe(true);
    const more = { ...late, extraTimeUntil: day("2027-02-01") };
    expect(isLocked(more, DAYS, day("2027-01-15"))).toBe(false);
    expect(isLocked(more, DAYS, day("2027-02-01"))).toBe(true);
  });

  it("at the end of a cancelled plan, never while it runs", () => {
    const ended = {
      ...NOTHING,
      state: "ended" as const,
      endedAt: day("2027-01-10"),
    };
    expect(isLocked(ended, DAYS, day("2027-01-10"))).toBe(true);
    for (const state of ["trial", "active"] as const) {
      expect(lockDate({ ...ended, state }, DAYS)).toBeNull();
    }
  });
});

describe("noticeFor", () => {
  const kindOn = (subscription: SubscriptionTimes, text: string) =>
    noticeFor(subscription, DAYS, day(text))?.kind ?? null;

  it("before the trial ends, but not if it was cancelled", () => {
    const trial = {
      ...NOTHING,
      state: "trial" as const,
      trialEndsAt: day("2027-01-20"),
    };
    expect(kindOn(trial, "2027-01-16")).toBeNull();
    expect(kindOn(trial, "2027-01-17")).toBe("trialEnds");
    expect(
      kindOn({ ...trial, cancelAtPeriodEnd: true }, "2027-01-18")
    ).toBeNull();
  });

  it("step by step while a payment is open", () => {
    const late = {
      ...NOTHING,
      state: "pastDue" as const,
      pastDueSince: day("2027-01-01"),
    };
    expect(kindOn(late, "2027-01-01")).toBe("paymentFailed");
    expect(kindOn(late, "2027-01-08")).toBe("paymentReminder");
    expect(kindOn(late, "2027-01-12")).toBe("soonReadOnly");
    expect(kindOn(late, "2027-01-15")).toBe("readOnly");
    // The next time counts again.
    expect(
      noticeFor(
        { ...late, pastDueSince: day("2027-03-01") },
        DAYS,
        day("2027-03-01")
      )?.key
    ).not.toBe(noticeFor(late, DAYS, day("2027-01-01"))?.key);
  });
});

describe("moveOn", () => {
  const LEDGER: Ledger = {
    state: "trial",
    interval: "month",
    anchor: day("2027-01-01"),
    trialEndsAt: day("2027-01-15"),
    periodStart: day("2027-01-01"),
    periodEnd: day("2027-01-15"),
    cancelAtPeriodEnd: false,
    endedAt: null,
  };
  const same = <L>(ledger: L) => ledger;

  it("catches up with every period that was missed", () => {
    const { ledger, begun } = moveOn(LEDGER, day("2027-03-20"), same);
    expect(ledger.state).toBe("active");
    expect(begun.map(({ period }) => period.start)).toEqual([
      day("2027-01-15"),
      day("2027-02-15"),
      day("2027-03-15"),
    ]);
    expect(ledger.periodEnd).toEqual(day("2027-04-15"));
    expect(moveOn(ledger, day("2027-03-20"), same).begun).toEqual([]);
  });

  it("ends what was cancelled, without another invoice", () => {
    const { ledger, begun } = moveOn(
      { ...LEDGER, cancelAtPeriodEnd: true },
      day("2027-03-20"),
      same
    );
    expect(ledger).toMatchObject({
      state: "ended",
      endedAt: day("2027-01-15"),
    });
    expect(begun).toEqual([]);
  });
});

describe("prorated", () => {
  const current = {
    interval: "month" as const,
    netCents: 3_000,
    start: day("2027-04-01"),
    end: day("2027-05-01"),
  };
  it("charges the difference for the rest of the time", () => {
    const at = day("2027-04-16");
    expect(prorated(current, { interval: "month", netCents: 6_000 }, at)).toBe(
      1_500
    );
    expect(prorated(current, { interval: "month", netCents: 1_000 }, at)).toBe(
      0
    );
    expect(prorated(current, { interval: "year", netCents: 30_000 }, at)).toBe(
      28_500
    );
  });
});
