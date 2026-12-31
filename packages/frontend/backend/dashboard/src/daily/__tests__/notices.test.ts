import { describe, expect, it } from "vitest";
import {
  choiceFor,
  isQuiet,
  noticeStandardChanges,
  occasionsFor,
  readNoticeSettings,
  routeNotice,
  STANDARD_NOTICES,
  viennaHour,
  withChoice,
} from "../notices";

const DIGEST = { hour: 7, day: "Mon" } as const;
/** Thursday, 7 January 2027, in winter time (UTC+1). */
const at = (time: string, day = "2027-01-07") =>
  new Date(`${day}T${time}:00+01:00`);
const PROJECT = "0123456789abcdef01234567";

const route = (
  mail: "now" | "collected" | "off",
  now: Date,
  settings = {},
  submitId: string | null = PROJECT
) =>
  routeNotice({
    choice: { dashboard: true, app: true, mail },
    settings: { ...STANDARD_NOTICES, ...settings },
    submitId,
    digest: DIGEST,
    now,
  });

describe("the standard", () => {
  it("is what the mails always did", () => {
    const none = { choices: {} };
    const mails = (key: Parameters<typeof choiceFor>[0]) =>
      choiceFor(key, none).mail;
    for (const key of ["message", "stepAssigned", "due", "rule"] as const) {
      expect(mails(key), key).toBe("now");
    }
    for (const key of ["file", "booking", "submitCreated"] as const) {
      expect(mails(key), key).toBe("off");
    }
  });

  it("company before program, person before company", () => {
    const company = { choices: { file: { mail: "collected" } } } as const;
    expect(choiceFor("file", company).mail).toBe("collected");
    const own = { choices: { file: { dashboard: false } } };
    expect(choiceFor("file", company, own)).toMatchObject({
      mail: "collected",
      dashboard: false,
    });
  });

  it("only what is different is kept", () => {
    const changed = withChoice({}, "file", { mail: "now" });
    expect(changed).toEqual({ file: { mail: "now" } });
    expect(withChoice(changed, "file", { mail: "off" })).toEqual({});
  });

  it("customers do not choose about the office", () => {
    const customer = occasionsFor({ base: "customer" });
    expect(customer).toContain("message");
    expect(customer).not.toContain("booking");
    expect(customer).not.toContain("invoice");
    expect(occasionsFor({ base: "crew" })).toContain("booking");
    expect(occasionsFor({ base: "crew" })).not.toContain("invoice");
    expect(occasionsFor({ base: "office" })).toContain("invoice");
  });

  it("nonsense in the database counts as standard", () => {
    for (const value of [null, 3, [], { quiet: { from: 30 }, muted: ["x"] }]) {
      expect(readNoticeSettings(value)).toEqual(STANDARD_NOTICES);
    }
    expect(
      readNoticeSettings({ choices: { file: { mail: "$ne" }, x: {} } }).choices
    ).toEqual({});
  });

  it("the Änderungsprotokoll says it in words", () => {
    expect(
      noticeStandardChanges(
        { choices: {} },
        { choices: { file: { mail: "collected" } } }
      )
    ).toEqual([
      {
        key: "Neue Datei",
        before: "Glocke, E-Mail: Keine E-Mail",
        after: "Glocke, E-Mail: Gesammelt",
      },
    ]);
  });
});

describe("when a mail goes out", () => {
  const quiet = { from: 19, to: 6, weekend: false };

  it("at once, or with the next collected one", () => {
    expect(route("now", at("10:20")).mail).toBe("now");
    expect(route("off", at("10:20")).mail).toBeNull();
    expect(route("collected", at("10:20")).mail).toEqual(
      at("07:00", "2027-01-08")
    );
    expect(route("collected", at("06:59")).mail).toEqual(at("07:00"));
    expect(route("collected", at("10:20"), { rhythm: "weekly" }).mail).toEqual(
      at("07:00", "2027-01-11")
    );
  });

  it("at the same hour of the clock in summer", () => {
    // Clocks change in the night to 28 March 2027.
    const mail = route("collected", at("10:00", "2027-03-27")).mail as Date;
    expect(viennaHour(mail)).toEqual({ hour: 7, day: "Sun" });
    expect(mail.toISOString()).toBe("2027-03-28T05:00:00.000Z");
  });

  it("not in quiet hours, but right after", () => {
    expect(route("now", at("19:00"), { quiet })).toMatchObject({
      dashboard: true,
      app: false,
      mail: at("06:00", "2027-01-08"),
    });
    expect(route("now", at("05:59"), { quiet }).mail).toEqual(at("06:00"));
    expect(route("now", at("06:00"), { quiet }).mail).toBe("now");
    // Saturday: after the weekend.
    const weekend = { quiet: { ...quiet, weekend: true } };
    expect(route("now", at("12:00", "2027-01-09"), weekend).mail).toEqual(
      at("06:00", "2027-01-11")
    );
    expect(isQuiet(at("12:00"), { from: 8, to: 8, weekend: false })).toBe(
      false
    );
  });

  it("never about a muted project; it only stands in the list", () => {
    const muted = { muted: [PROJECT] };
    expect(route("now", at("10:00"), muted)).toEqual({
      dashboard: true,
      isQuiet: true,
      mail: null,
      app: false,
    });
    expect(route("now", at("10:00"), muted, null).mail).toBe("now");
  });
});
