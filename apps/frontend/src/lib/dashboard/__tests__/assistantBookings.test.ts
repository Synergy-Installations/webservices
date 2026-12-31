import { beforeEach, describe, expect, it, vi } from "vitest";
import Booking from "@com.synergy/frontend-backend-dashboard/booking";
import EquipmentDay from "@com.synergy/frontend-backend-dashboard/models/equipmentDay";
import {
  addDays,
  todayKey,
} from "@com.synergy/frontend-backend-dashboard/montageDates";
import { DEFAULT_COMPANY_EMAIL as OFFICE } from "@com.synergy/frontend-backend-dashboard/defaultMembers";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import TeamDayOccupancy from "@com.synergy/frontend-backend-dashboard/teamDayOccupancy";
import { cardFor, freeDaysFor, lineOf } from "../testing/assistant";
import { click } from "../testing/click";
import {
  emailOf,
  IDS,
  newWorld,
  SECRETS,
  switchFeatures,
  withoutBooking,
} from "../testing/world";

const mails = vi.hoisted(() => [] as string[]);

// Real routes, several in one test: slow while other checks run.
vi.setConfig({ testTimeout: 30_000 });

vi.mock(
  "@com.synergy/frontend-backend-dashboard/platform/companyContext",
  async (load) =>
    (
      await import("../../../../../../packages/frontend/backend/dashboard/src/platform/__tests__/operatorByDefault")
    ).operatorByDefault(load)
);
vi.mock(
  "@clerk/nextjs/server",
  async () => (await import("../testing/login")).clerk
);
vi.mock("next/headers", async () => {
  const { login } = await import("../testing/login");
  return { headers: () => login.current };
});
vi.mock("@com.synergy/frontend-backend-dashboard/mongodb", () => ({
  default: async () => {},
  dbConnect: async () => {},
}));
vi.mock("@com.synergy/frontend-backend-dashboard/sendDashboardMail", () => {
  const send = async (to: string | string[]) => {
    mails.push(...[to].flat());
    return { sent: [to].flat(), failed: [] };
  };
  return { sendDashboardMail: send, sendDashboardMailEach: send };
});

beforeEach(async () => {
  mails.length = 0;
  await newWorld();
});

const current = () =>
  Booking.findOne({
    inquiryId: IDS.submit,
    status: { $in: ["confirmed", "reserved"] },
  }).lean<any>();

const plan = async (art: "fix" | "reservieren", more: object = {}) => {
  await withoutBooking();
  const [beginn] = await freeDaysFor("office");
  return cardFor("office", "termin_planen", { art, beginn, ...more });
};

describe("planning", () => {
  it("reserves, says until when and who gets a mail, then makes it fixed", async () => {
    const proposal = await plan("reservieren");
    expect(proposal.title).toBe("Termin reservieren");
    expect(lineOf(proposal, "Team")).toBe("Team Süd");
    expect(lineOf(proposal, "Reserviert bis")).toContain("wieder frei");
    expect(lineOf(proposal, "E-Mail bekommen")).toBe("Team Süd, das Büro");
    expect(lineOf(proposal, "Kunde")).toBe("yes");

    expect((await click("office", proposal, { customer: "no" })).status).toBe(
      201
    );
    expect(mails.sort()).toEqual([emailOf("crew"), OFFICE].sort());
    expect(await current()).toMatchObject({
      status: "reserved",
      startDate: proposal.action.body.startDate,
      reservedUntil: proposal.action.body.reservedUntil,
    });

    const fix = await cardFor("office", "termin_fix_machen");
    // The customer was not to be told, and is not told now.
    expect(lineOf(fix, "E-Mail bekommen")).toBe("Team Süd, das Büro");
    expect((await click("office", fix)).status).toBe(200);
    expect(await current()).toMatchObject({ status: "confirmed" });
    await expect(cardFor("office", "termin_fix_machen")).rejects.toThrow(
      "schon fix"
    );
  });

  it("tells the customer unless the office says no", async () => {
    await click("office", await plan("fix"));
    expect(mails).toContain(emailOf("customer"));
  });

  it("never proposes a day that is taken", async () => {
    await withoutBooking();
    const [first, second] = await freeDaysFor("office");
    await TeamDayOccupancy.create({
      teamId: IDS.teams.own,
      dateKey: first,
      type: "block",
    });
    await expect(
      cardFor("office", "termin_planen", { art: "fix", beginn: first })
    ).rejects.toThrow("kann diese Arbeit nicht beginnen");

    // Free when the card was made, taken when it is clicked.
    const proposal = await cardFor("office", "termin_planen", {
      art: "fix",
      beginn: second,
    });
    await TeamDayOccupancy.create({
      teamId: IDS.teams.own,
      dateKey: second,
      type: "block",
    });
    expect((await click("office", proposal)).status).toBe(409);
    expect(await current()).toBeNull();
    expect(mails).toEqual([]);
  });

  it("checks equipment, dates and the address first", async () => {
    await withoutBooking();
    const [beginn] = await freeDaysFor("office");
    const wish = { art: "reservieren", beginn };
    await expect(
      cardFor("office", "termin_planen", { ...wish, reserviert_bis: beginn })
    ).rejects.toThrow("Tag vor der Montage");

    const withCrane = { ...wish, geraete: [IDS.equipment] };
    const proposal = await cardFor("office", "termin_planen", withCrane);
    expect(lineOf(proposal, "Geräte")).toBe("Kran");
    await EquipmentDay.create({
      equipmentId: IDS.equipment,
      dateKey: beginn,
      bookingId: IDS.foreignBooking,
      submitId: IDS.foreign,
    });
    await expect(cardFor("office", "termin_planen", withCrane)).rejects.toThrow(
      "Kran ist am"
    );
    expect((await click("office", proposal)).answer.message).toContain("Kran");

    await Submit.updateOne(
      { _id: IDS.submit },
      { $set: { "manual.address": "" } }
    );
    await expect(cardFor("office", "termin_planen", wish)).rejects.toThrow(
      "fehlt die Adresse"
    );
  });

  it("says so when no mails go out, or reserving is off", async () => {
    await switchFeatures(["bookingMails"]);
    const proposal = await plan("fix");
    expect(lineOf(proposal, "E-Mail")).toContain("ausgeschaltet");
    await switchFeatures(["bookingHold"]);
    await expect(plan("reservieren")).rejects.toThrow(
      "Reservieren ist ausgeschaltet"
    );
  });
});

describe("changing", () => {
  it("moves the appointment and keeps the team", async () => {
    const [, , , day] = await freeDaysFor("office");
    const proposal = await cardFor("office", "termin_verschieben", {
      beginn: day,
    });
    expect(lineOf(proposal, "Bisher")).toContain("Team Süd");
    await click("office", proposal);
    const booking = await current();
    expect(booking.startDate).toBe(day);
    expect(booking.teamIds.map(String)).toEqual([IDS.teams.own]);
  });

  it("cancels once, and frees the days", async () => {
    await click("office", await plan("fix"));
    mails.length = 0;
    const proposal = await cardFor("office", "termin_absagen", {
      kunde_informieren: false,
    });
    await click("office", proposal);
    expect(await current()).toBeNull();
    expect(
      await TeamDayOccupancy.find({ inquiryId: IDS.submit }).lean()
    ).toEqual([]);
    expect(mails).not.toContain(emailOf("customer"));
    const sent = mails.length;
    await click("office", proposal);
    expect(mails).toHaveLength(sent);
  });

  it("offers the teams that are free on the same days", async () => {
    await click("office", await plan("fix"));
    mails.length = 0;
    const proposal = await cardFor("office", "team_tauschen");
    const { edit } = proposal.lines.find(({ label }) => label === "Neu")!;
    expect(edit?.options?.map(({ label }) => label)).toEqual([
      SECRETS.otherTeam,
    ]);
    expect((await click("office", proposal)).status).toBe(200);
    expect((await current()).teamIds.map(String)).toEqual([IDS.teams.other]);
    expect(mails).not.toContain(emailOf("customer"));
  });
});

describe("a Montageteam", () => {
  it("reserves for itself, and gives up only that", async () => {
    await expect(cardFor("crew", "termin_absagen")).rejects.toThrow(
      "nur das Büro"
    );
    await withoutBooking();
    const [beginn] = await freeDaysFor("crew");
    await expect(
      cardFor("crew", "termin_planen", { art: "fix", beginn })
    ).rejects.toThrow("nur das Büro");
    const proposal = await cardFor("crew", "termin_planen", {
      art: "reservieren",
      beginn,
      // Cannot be chosen by a Monteur.
      teams: [IDS.teams.other],
    });
    expect(proposal.action.body).not.toHaveProperty("teamIds");
    expect(lineOf(proposal, "Team")).toBe("Team Süd");
    expect((await click("crew", proposal)).status).toBe(201);
    expect((await current()).teamIds.map(String)).toEqual([IDS.teams.own]);
    await click("crew", await cardFor("crew", "termin_absagen"));
    expect(await current()).toBeNull();
  });

  it("says no with a reason, and the office learns of it", async () => {
    await expect(
      cardFor("crew", "termin_antworten", { zusage: false })
    ).rejects.toThrow("warum");
    const proposal = await cardFor("crew", "termin_antworten", {
      zusage: false,
      grund: "Zwei sind krank",
    });
    await click("crew", proposal, { reason: "Zwei Leute sind krank" });
    expect((await current()).teamResponses).toMatchObject([
      { status: "declined", reason: "Zwei Leute sind krank" },
    ]);
    expect(mails).toEqual([OFFICE]);
  });
});

describe("the customer", () => {
  it("chooses a day, and moves it later", async () => {
    await withoutBooking();
    const [first, second] = await freeDaysFor("customer");
    const proposal = await cardFor("customer", "termin_waehlen", {
      beginn: first,
    });
    expect(proposal.title).toBe("Termin buchen");
    expect((await click("customer", proposal)).status).toBe(201);
    expect(await current()).toMatchObject({
      startDate: first,
      bookedBy: "customer",
    });
    const move = await cardFor("customer", "termin_waehlen", {
      beginn: second,
    });
    expect(move.title).toBe("Termin verschieben");
    await click("customer", move);
    expect((await current()).startDate).toBe(second);
  });

  it("cannot move what the office has planned, nor book when it is off", async () => {
    const beginn = addDays(todayKey(), 60);
    await expect(
      cardFor("customer", "termin_waehlen", { beginn })
    ).rejects.toThrow("vergibt hier das Büro");
    await withoutBooking();
    await switchFeatures(["customerSelfBooking"]);
    await expect(
      cardFor("customer", "termin_waehlen", { beginn })
    ).rejects.toThrow("vergibt hier das Büro");
  });
});
