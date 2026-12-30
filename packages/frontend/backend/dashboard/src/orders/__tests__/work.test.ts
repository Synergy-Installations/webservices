import { describe, expect, it } from "vitest";
import {
  ExtraActor,
  ExtraService,
  extraServicesFor,
  extraStateLabel,
  extraStep,
  mayEditExtra,
  parseExtraPrice,
  parseExtraService,
} from "../extraServices";
import { summarizeWork } from "../workSummary";
import { minutesOf, parseWorkTime, personHours } from "../workTime";

const TODAY = "2027-03-10";
const NOW = new Date("2027-03-10T12:00:00Z");
const OFFICE: ExtraActor = { role: "office", mayManage: true, dbUserId: "b" };
const CREW: ExtraActor = { role: "crew", mayManage: false, dbUserId: "m" };
const CUSTOMER: ExtraActor = {
  role: "customer",
  mayManage: false,
  dbUserId: "k",
};

const time = {
  day: "2027-03-09",
  persons: "2",
  names: " Anna, Ben ",
  from: "7:30",
  to: "16:00",
  breakMinutes: "30",
  km: "42,5",
  note: "",
};

const service = (over: Partial<ExtraService> = {}): ExtraService => ({
  _id: "1",
  day: "2027-03-09",
  what: "Kabelkanal versetzt",
  persons: 2,
  hours: 1.5,
  material: "",
  km: 10,
  performedBy: "Anna",
  photos: [],
  createdBy: "m",
  state: "open",
  reason: "",
  price: {
    cents: 10_000,
    source: "von Hand",
    assumed: false,
    asOf: "2027-03-09",
  },
  sharedAt: null,
  confirmed: null,
  ...over,
});

describe("worked hours", () => {
  it("reads a day", () => {
    const parsed = parseWorkTime(time, TODAY);
    expect(parsed).toEqual({
      value: {
        day: "2027-03-09",
        persons: 2,
        names: "Anna, Ben",
        from: "07:30",
        to: "16:00",
        breakMinutes: 30,
        km: 42.5,
        note: "",
      },
    });
    expect("value" in parsed && personHours(parsed.value)).toBe(16);
  });

  it.each([
    [{ day: "2027-03-11" }, "Der Tag liegt in der Zukunft."],
    [{ day: "2027-02-30" }, "Bitte den Tag wählen."],
    [{ to: "7:00" }, "Das Ende muss nach dem Beginn liegen."],
    [{ from: "" }, "Bitte Beginn und Ende eintragen."],
    [{ breakMinutes: "600" }, "Die Pause ist länger als die Arbeitszeit."],
    [{ breakMinutes: "viel" }, "Bitte die Pause in Minuten eintragen."],
    [{ km: "-1" }, "Bitte die Kilometer prüfen."],
  ])("refuses %o", (wrong, error) => {
    expect(parseWorkTime({ ...time, ...wrong }, TODAY)).toEqual({ error });
  });

  it("knows times of day", () => {
    expect(minutesOf("23:59")).toBe(1439);
    expect(minutesOf("24:00")).toBeNull();
    expect(minutesOf("7.30")).toBeNull();
  });
});

describe("extra work", () => {
  it("reads what the Monteur typed and nothing else", () => {
    expect(
      parseExtraService(
        {
          day: "2027-03-09",
          what: " Kabelkanal versetzt ",
          persons: 2,
          hours: "1,5",
          state: "checked",
          price: { cents: 1 },
          sharedAt: NOW,
        },
        TODAY
      )
    ).toEqual({
      value: {
        day: "2027-03-09",
        what: "Kabelkanal versetzt",
        persons: 2,
        hours: 1.5,
        material: "",
        km: 0,
        performedBy: "",
      },
    });
    expect(parseExtraService({ day: TODAY }, TODAY)).toHaveProperty("error");
  });

  it("reads the price with its source", () => {
    expect(parseExtraPrice({ euro: "1.200,50", assumed: true }, TODAY)).toEqual(
      {
        value: {
          cents: 120_050,
          source: "vom Büro eingetragen",
          assumed: true,
          asOf: TODAY,
        },
      }
    );
    expect(parseExtraPrice({ euro: "" }, TODAY)).toEqual({ value: null });
    expect(parseExtraPrice({ euro: "-5" }, TODAY)).toHaveProperty("error");
  });

  it("never sends a price to Monteur or customer", () => {
    const shown = service({ state: "checked", sharedAt: NOW });
    const hidden = service({ _id: "2" });
    expect(extraServicesFor("office", true, [shown])[0].price).toBeTruthy();
    expect(extraServicesFor("office", false, [shown])[0]).not.toHaveProperty(
      "price"
    );
    const crew = extraServicesFor("crew", true, [shown, hidden]);
    expect(crew).toHaveLength(2);
    expect(JSON.stringify(crew)).not.toContain("10000");
    const customer = extraServicesFor("customer", true, [shown, hidden]);
    expect(customer.map((entry) => entry._id)).toEqual(["1"]);
    expect(Object.keys(customer[0])).not.toEqual(
      expect.arrayContaining(["price"])
    );
    expect(customer[0]).not.toHaveProperty("reason");
    expect(customer[0]).not.toHaveProperty("createdBy");
    expect(extraServicesFor("guest", true, [shown])).toEqual([]);
  });

  it("who wrote it may change it until it is checked", () => {
    expect(mayEditExtra(CREW, service())).toBe(true);
    expect(mayEditExtra(CREW, service({ state: "returned" }))).toBe(true);
    expect(mayEditExtra(CREW, service({ state: "checked" }))).toBe(false);
    expect(mayEditExtra(CREW, service({ createdBy: "x" }))).toBe(false);
    expect(mayEditExtra(OFFICE, service({ state: "checked" }))).toBe(true);
    expect(mayEditExtra(OFFICE, service({ sharedAt: NOW }))).toBe(false);
    expect(mayEditExtra(CUSTOMER, service({ createdBy: "k" }))).toBe(false);
  });

  it("goes from the Monteur over the office to the customer", () => {
    const step = (
      action: Parameters<typeof extraStep>[0],
      actor: ExtraActor,
      from: Partial<ExtraService>,
      input = {}
    ) => extraStep(action, actor, service(from), { now: NOW, ...input });
    expect(step("check", CREW, {})).toHaveProperty("isForbidden", true);
    expect(step("check", OFFICE, {})).toMatchObject({
      update: { state: "checked" },
    });
    expect(step("return", OFFICE, {})).toHaveProperty("error");
    expect(step("return", OFFICE, {}, { reason: "Foto fehlt" })).toMatchObject({
      update: { state: "returned", reason: "Foto fehlt" },
    });
    expect(step("share", OFFICE, {})).toHaveProperty("error");
    expect(step("share", OFFICE, { state: "checked" })).toMatchObject({
      update: { sharedAt: NOW },
    });
    const shown = { state: "checked", sharedAt: NOW } as const;
    expect(step("confirm", OFFICE, shown)).toHaveProperty("isForbidden", true);
    expect(step("confirm", CUSTOMER, {})).toHaveProperty("error");
    expect(
      step("confirm", CUSTOMER, shown, { name: "Kim Muster" })
    ).toMatchObject({
      filter: { confirmed: null },
      update: { confirmed: { userId: "k", name: "Kim Muster" } },
    });
    const confirmed = { userId: "k", name: "", at: NOW };
    for (const action of ["check", "return", "share", "unshare"] as const) {
      expect(
        step(action, OFFICE, { ...shown, confirmed }, { reason: "x" })
      ).toHaveProperty("error");
    }
    expect(extraStateLabel(service({ ...shown, confirmed }))).toBe("Bestätigt");
  });
});

describe("workSummary", () => {
  it("adds up hours, km, prices and what is open", () => {
    const parsed = parseWorkTime(time, TODAY);
    if ("error" in parsed) throw new Error(parsed.error);
    const task = (done: boolean, needsPhoto = false) =>
      ({ done, needsPhoto, photos: [] }) as any;
    const summary = summarizeWork({
      times: [parsed.value],
      services: [
        service({ state: "checked", sharedAt: NOW }),
        service({ day: "2027-03-10", price: null, state: "checked" }),
        service({ state: "returned", hours: 9 }),
        service({ state: "open", km: 0 }),
      ],
      steps: [{ tasks: [task(true), task(false, true)] }, {}],
      material: [
        {
          _id: "l1",
          articleId: null,
          name: "Schiene",
          quantity: 12,
          unit: "piece",
          source: "von Hand",
          assumed: false,
          asOf: TODAY,
          state: "installed",
          installed: 11,
          dealer: "",
          note: "",
        },
      ],
    });
    expect(summary.hours).toEqual({ regular: 16, extra: 9, total: 25 });
    expect(summary.days).toEqual(["2027-03-09", "2027-03-10"]);
    expect(summary.km).toBe(62.5);
    expect(summary.extraServices).toEqual({
      total: 4,
      unchecked: 2,
      withoutPrice: 1,
      waitingForCustomer: 1,
      confirmed: 0,
      priceCents: 10_000,
      hasAssumedPrice: false,
    });
    expect(summary.tasks).toMatchObject({ total: 2, open: 1 });
    expect(summary.material).toMatchObject({
      total: 1,
      missing: 0,
      installed: [{ planned: 12, installed: 11 }],
    });
  });
});
