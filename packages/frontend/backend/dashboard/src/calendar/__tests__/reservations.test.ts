import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../db/utils/mongodb", () => ({ dbConnect: vi.fn() }));
vi.mock("../../platform/companyContext", async (load) =>
  (
    await import("../../platform/__tests__/operatorByDefault")
  ).operatorByDefault(load)
);
const { on, mails } = vi.hoisted(() => ({
  on: new Set<string>(),
  mails: [] as { to: string; subject: string; files: string[] }[],
}));
vi.mock("../../platform/featureStore", () => ({
  isFeatureOn: async (key: string) => on.has(key),
  featureConfig: async () => ({ holdDays: 7, reminderDaysBefore: 2 }),
}));
vi.mock("../../helper/api/email/sendDashboardMail", () => ({
  sendDashboardMail: async (to: string, content: any, files: any[]) => {
    if (to.startsWith("refused")) throw new Error("550");
    mails.push({
      to,
      subject: content.subject,
      files: files.map((file) => String(file.content)),
    });
  },
}));

import mongoose from "mongoose";
import Booking from "../../db/models/booking";
import Equipment from "../../db/models/equipment";
import EquipmentDay from "../../db/models/equipmentDay";
import MontageTeamApplication from "../../db/models/montageTeamApplication";
import MontageSettings from "../../db/models/settings";
import Submit from "../../db/models/submit";
import Team from "../../db/models/team";
import TeamDayOccupancy from "../../db/models/teamDayOccupancy";
import User from "../../db/models/user";
import {
  cancelBooking,
  createBlock,
  getSubmitBooking,
  reassignBooking,
  rescheduleSubmit,
  reserveSubmit,
  scheduleSubmit,
} from "../../scheduling/booking";
import { findAvailableStartDates } from "../../scheduling/availability";
import { confirmHold } from "../confirmHold";
import { listEquipment, setBookingEquipment } from "../equipment";
import { defaultReservationEnd, reminderDay } from "../reservationDays";
import { tendReservations } from "../reservations";
import {
  answerForTeam,
  findSubstitutes,
  substituteTeams,
} from "../teamResponse";
import { useMemoryDb } from "./memoryDb";

const db = useMemoryDb([
  Booking,
  Equipment,
  EquipmentDay,
  MontageSettings,
  MontageTeamApplication,
  Submit,
  Team,
  TeamDayOccupancy,
  User,
]);
const id = () => String(new mongoose.Types.ObjectId());
const [NORD, SUED] = [id(), id()].sort();
const [EVA, MAX, IDA] = [id(), id(), id()];

/** Monday; 2027-02-01 is a Monday as well, no holiday around it. */
const TODAY = new Date("2027-01-11T09:00:00+01:00");
const START = "2027-02-01";
const at = (day: string, time = "09:00") => new Date(`${day}T${time}:00+01:00`);

const plan = (submitId: string, more: object = {}) => ({
  submitId,
  startDate: START,
  teamIds: [NORD],
  ...more,
});
const reserve = (submitId: string, more: object = {}) =>
  reserveSubmit({ reservedUntil: "2027-01-18", ...plan(submitId, more) });
const code = (work: Promise<unknown>) =>
  work.then(
    () => "ok",
    (error) => error.code ?? error.message
  );
const daysOf = (teamId: string) =>
  db
    .all(TeamDayOccupancy)
    .filter((day) => String(day.teamId) === teamId)
    .map((day) => `${day.dateKey} ${day.type}`)
    .sort();

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: TODAY });
  db.clear();
  on.clear();
  on.add("bookingMails");
  mails.length = 0;
  await Team.create([
    { _id: NORD, name: "Team Nord" },
    { _id: SUED, name: "Team Süd" },
  ]);
  await User.collection.insertOne({
    _id: new mongoose.Types.ObjectId(),
    emailAddress: "nord@example.com",
    montageTeamId: new mongoose.Types.ObjectId(NORD),
  });
  for (const [_id, name] of [
    [EVA, "Eva"],
    [MAX, "Max"],
    [IDA, "Ida"],
  ]) {
    await Submit.collection.insertOne({
      _id: new mongoose.Types.ObjectId(_id),
      emailAddress: `${name.toLowerCase()}@example.com`,
      members: [],
      manual: {
        firstName: name,
        lastName: "Muster",
        address: "Testgasse 1, 1010 Wien",
        phone: "",
        services: [],
      },
    });
  }
});
afterEach(() => vi.useRealTimers());

describe("Termin reservieren", () => {
  it("takes the days until the end, for everybody", async () => {
    await reserve(EVA);
    expect(daysOf(NORD)).toEqual(["2027-02-01 hold", "2027-02-02 hold"]);
    expect(await getSubmitBooking(EVA)).toMatchObject({
      status: "reserved",
      reservedUntil: "2027-01-18",
    });
    expect(await code(scheduleSubmit(plan(MAX)))).toBe("SLOT_TAKEN");
    expect(await code(reserve(MAX))).toBe("SLOT_TAKEN");
    expect(await code(reserve(EVA))).toBe("ALREADY_BOOKED");
    expect(await code(scheduleSubmit(plan(EVA, { teamIds: [SUED] })))).toBe(
      "ALREADY_BOOKED"
    );
  });

  it("needs a last day before the Montage, not in the past", async () => {
    for (const reservedUntil of [START, "2027-02-15", "2027-01-10", "bald"]) {
      expect(await code(reserve(EVA, { reservedUntil }))).toBe(
        "INVALID_RESERVATION_END"
      );
    }
    expect(db.all(TeamDayOccupancy)).toEqual([]);
    expect(defaultReservationEnd(START, 7, TODAY)).toBe("2027-01-18");
    expect(defaultReservationEnd("2027-01-14", 7, TODAY)).toBe("2027-01-13");
    expect(defaultReservationEnd("2027-01-11", 7, TODAY)).toBeNull();
  });

  it("is free the moment the last day is over, without any clean-up", async () => {
    await reserve(EVA);
    vi.setSystemTime(at("2027-01-18", "23:59"));
    expect(await code(scheduleSubmit(plan(MAX)))).toBe("SLOT_TAKEN");
    expect(await getSubmitBooking(EVA)).toBeTruthy();

    vi.setSystemTime(at("2027-01-19", "00:00"));
    // The old days are still stored, but do not count.
    expect(daysOf(NORD)).toHaveLength(2);
    expect(await getSubmitBooking(EVA)).toBeNull();
    const free = await findAvailableStartDates({ kWp: 5, teamIds: [NORD] });
    expect(free.map((slot) => slot.startDate)).toContain("2027-02-02");

    expect(await code(scheduleSubmit(plan(MAX)))).toBe("ok");
    expect(daysOf(NORD)).toEqual(["2027-02-01 booking", "2027-02-02 booking"]);
    expect(await confirmHold(EVA)).toMatchObject({ result: "expired" });
  });

  it("lets a block and another team take days that have run out", async () => {
    await reserve(EVA);
    vi.setSystemTime(at("2027-01-19"));
    await createBlock({ teamId: NORD, from: START, to: START });
    expect(daysOf(NORD)).toContain("2027-02-01 block");

    await reserve(MAX, { teamIds: [SUED], reservedUntil: "2027-01-20" });
    vi.setSystemTime(at("2027-01-21"));
    const { bookingId } = await scheduleSubmit(
      plan(IDA, { startDate: "2027-02-03" })
    );
    await reassignBooking({
      bookingId: String(bookingId),
      fromTeamId: NORD,
      toTeamId: SUED,
    });
    expect(daysOf(SUED)).toContain("2027-02-03 booking");
  });

  it("can be extended and moved, and stays one booking", async () => {
    await reserve(EVA);
    const moved = await rescheduleSubmit({
      ...plan(EVA, { startDate: "2027-02-02" }),
      reservedUntil: "2027-01-25",
    });
    expect(moved.previousId).toBeTruthy();
    expect(daysOf(NORD)).toEqual(["2027-02-02 hold", "2027-02-03 hold"]);
    const active = db.all(Booking).filter((b) => b.activeInquiryId);
    expect(active).toHaveLength(1);
    expect(active[0]).toMatchObject({
      status: "reserved",
      reservedUntil: "2027-01-25",
      calendarSequence: 1,
    });
  });

  it("never turns a fixed appointment into one that runs out", async () => {
    await scheduleSubmit(plan(EVA));
    expect(
      await code(
        rescheduleSubmit({ ...plan(EVA), reservedUntil: "2027-01-18" })
      )
    ).toBe("ALREADY_BOOKED");
    expect(daysOf(NORD)).toEqual(["2027-02-01 booking", "2027-02-02 booking"]);
  });
});

describe("confirmHold", () => {
  it("makes the reservation fixed, once", async () => {
    await reserve(EVA);
    mails.length = 0;
    const [first, second] = await Promise.all([
      confirmHold(EVA),
      confirmHold(EVA),
    ]);
    expect([first.result, second.result].sort()).toEqual([
      "already-confirmed",
      "confirmed",
    ]);
    expect(first).toMatchObject({ startDate: START, endDate: "2027-02-02" });
    vi.setSystemTime(at("2027-01-25"));
    expect(await tendReservations()).toEqual({
      released: 0,
      notices: 0,
      reminders: 0,
    });
    expect(await getSubmitBooking(EVA)).toMatchObject({ status: "confirmed" });
    expect(daysOf(NORD)).toEqual(["2027-02-01 booking", "2027-02-02 booking"]);
    expect(db.all(TeamDayOccupancy).some((day) => day.expiresAt)).toBe(false);
    expect(mails.map((mail) => mail.to).sort()).toEqual([
      "eva@example.com",
      "nord@example.com",
      "office@synergie.cc",
    ]);
    expect(mails[0].files[0]).toContain("SEQUENCE:0");
  });

  it("does nothing without a reservation", async () => {
    expect(await confirmHold(EVA)).toEqual({ result: "none" });
    await scheduleSubmit(plan(EVA));
    expect(await confirmHold(EVA)).toMatchObject({
      result: "already-confirmed",
    });
  });

  it("does not book when the database has already removed days", async () => {
    await reserve(EVA);
    await TeamDayOccupancy.deleteOne({ dateKey: START });
    expect(await confirmHold(EVA)).toMatchObject({ result: "expired" });
    expect(daysOf(NORD)).toEqual(["2027-02-02 hold"]);
  });

  it("stands even if a mail fails", async () => {
    await Submit.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(EVA) },
      { $set: { emailAddress: "refused@example.com" } }
    );
    await reserve(EVA);
    expect(await confirmHold(EVA)).toMatchObject({
      result: "confirmed",
      mailsFailed: true,
    });
  });
});

describe("Erinnerung und Ablauf", () => {
  const subjects = () => mails.map((mail) => `${mail.to}: ${mail.subject}`);

  it("reminds two days before, each person once", async () => {
    await reserve(EVA);
    vi.setSystemTime(at("2027-01-15"));
    expect(await tendReservations()).toMatchObject({ reminders: 0 });
    vi.setSystemTime(at("2027-01-16"));
    const runs = await Promise.all([tendReservations(), tendReservations()]);
    expect(runs.map((run) => run.reminders).sort()).toEqual([0, 1]);
    expect(subjects()).toEqual([
      "eva@example.com: Ihr reservierter Montagetermin: noch bis Mo., 18.01.2027",
      expect.stringContaining("nord@example.com: Reservierung endet am"),
      expect.stringContaining("office@synergie.cc: [Montagekalender]"),
    ]);
  });

  it("does not remind of a reservation shorter than that", () => {
    const createdAt = at("2027-01-11");
    expect(
      reminderDay({ reservedUntil: "2027-01-13", createdAt }, 2)
    ).toBeNull();
    expect(reminderDay({ reservedUntil: "2027-01-14", createdAt }, 2)).toBe(
      "2027-01-12"
    );
  });

  it("frees the days and tells everyone, once", async () => {
    await reserve(EVA);
    vi.setSystemTime(at("2027-01-19"));
    expect(await tendReservations()).toMatchObject({ released: 1, notices: 1 });
    expect(await tendReservations()).toMatchObject({ released: 0, notices: 0 });
    expect(db.all(TeamDayOccupancy)).toEqual([]);
    expect(subjects()).toHaveLength(3);
    expect(subjects()[0]).toContain("ist abgelaufen");
    expect(mails.every((mail) => !mail.files.length)).toBe(true);
  });

  it("says nothing when the Anfrage has a new appointment", async () => {
    await reserve(EVA);
    vi.setSystemTime(at("2027-01-19"));
    await scheduleSubmit(plan(EVA));
    expect(await tendReservations()).toMatchObject({ notices: 0 });
    expect(mails).toEqual([]);
  });

  it("tries again when nobody could be reached", async () => {
    await reserve(EVA, { informCustomer: false });
    await User.collection.deleteMany({});
    const send = await import("../../helper/api/email/sendDashboardMail");
    const refuse = vi
      .spyOn(send, "sendDashboardMail")
      .mockRejectedValue(new Error("SMTP is not configured"));
    vi.setSystemTime(at("2027-01-19"));
    expect(await tendReservations()).toMatchObject({ notices: 0 });
    refuse.mockRestore();
    expect(await tendReservations()).toMatchObject({ notices: 1 });
    expect(mails.map((mail) => mail.to)).toEqual(["office@synergie.cc"]);
  });
});

describe("gleichzeitig", () => {
  const outcome = async (works: Promise<unknown>[]) =>
    (await Promise.all(works.map(code))).sort();

  it("gives the same days to one of many", async () => {
    expect(
      await outcome([reserve(EVA), scheduleSubmit(plan(MAX)), reserve(IDA)])
    ).toEqual(["SLOT_TAKEN", "SLOT_TAKEN", "ok"]);
    expect(daysOf(NORD)).toHaveLength(2);
    expect(db.all(Booking)).toHaveLength(1);
  });

  it("gives one Anfrage one appointment", async () => {
    const results = await outcome([
      reserve(EVA),
      scheduleSubmit(plan(EVA, { teamIds: [SUED] })),
      reserve(EVA, { teamIds: [SUED], startDate: "2027-02-08" }),
    ]);
    expect(results.filter((result) => result === "ok")).toHaveLength(1);
    expect(db.all(Booking).filter((b) => b.activeInquiryId)).toHaveLength(1);
    // Nothing of the others stays behind.
    expect(db.all(TeamDayOccupancy)).toHaveLength(2);
  });

  it("gives days that have run out to one of two", async () => {
    await reserve(EVA);
    vi.setSystemTime(at("2027-01-19"));
    expect(
      await outcome([
        scheduleSubmit(plan(MAX)),
        reserve(IDA, { reservedUntil: "2027-01-25" }),
        tendReservations(),
      ])
    ).toEqual(["SLOT_TAKEN", "ok", "ok"]);
    expect(daysOf(NORD)).toHaveLength(2);
  });

  it("either fixes a reservation or moves it, never both", async () => {
    await reserve(EVA);
    await Promise.all([
      confirmHold(EVA),
      rescheduleSubmit(plan(EVA, { startDate: "2027-02-08" })),
    ]);
    const active = db.all(Booking).filter((b) => b.activeInquiryId);
    expect(active).toHaveLength(1);
    expect(daysOf(NORD)).toEqual(
      active[0].workingDays.map((day: string) => `${day} booking`)
    );
  });
});

describe("Geräte", () => {
  let crane: string;
  let trailer: string;
  beforeEach(async () => {
    on.add("equipment");
    crane = id();
    trailer = id();
    await Equipment.create([
      { _id: crane, name: "Kran", color: "#111111" },
      { _id: trailer, name: "Anhänger", color: "#222222", active: false },
    ]);
  });

  it("gives each one away once a day and names the conflict", async () => {
    await reserve(EVA, { equipmentIds: [crane] });
    const other = plan(MAX, { teamIds: [SUED], equipmentIds: [crane] });
    await expect(scheduleSubmit(other)).rejects.toMatchObject({
      code: "EQUIPMENT_TAKEN",
      detail: "Kran ist am 01.02.2027 und 02.02.2027 schon vergeben.",
    });
    // The team days of the failed booking are free again.
    expect(daysOf(SUED)).toEqual([]);
    const [, kran] = await listEquipment({ days: [START], submitId: MAX });
    expect(kran).toMatchObject({ name: "Kran", takenOn: [START] });
    const [, own] = await listEquipment({ days: [START], submitId: EVA });
    expect(own.takenOn).toEqual([]);

    vi.setSystemTime(at("2027-01-19"));
    expect(await code(scheduleSubmit(other))).toBe("ok");
    expect(db.all(EquipmentDay)).toHaveLength(2);
  });

  it("is refused to one of two at the same moment", async () => {
    const results = await Promise.all([
      code(scheduleSubmit(plan(EVA, { equipmentIds: [crane] }))),
      code(
        scheduleSubmit(plan(MAX, { teamIds: [SUED], equipmentIds: [crane] }))
      ),
    ]);
    expect(results.sort()).toEqual(["EQUIPMENT_TAKEN", "ok"]);
    expect(db.all(EquipmentDay)).toHaveLength(2);
  });

  it("moves along, is freed when cancelled and stays when confirmed", async () => {
    await reserve(EVA, { equipmentIds: [crane] });
    await rescheduleSubmit({
      ...plan(EVA, { startDate: "2027-02-08" }),
      reservedUntil: "2027-01-18",
    });
    expect(db.all(EquipmentDay).map((day) => day.dateKey)).toEqual([
      "2027-02-08",
      "2027-02-09",
    ]);
    await confirmHold(EVA);
    expect(db.all(EquipmentDay).some((day) => day.expiresAt)).toBe(false);
    const booking = await getSubmitBooking(EVA);
    await cancelBooking(String(booking._id));
    expect(db.all(EquipmentDay)).toEqual([]);
  });

  it("does not stop a customer who moves the appointment", async () => {
    await scheduleSubmit(
      plan(MAX, {
        teamIds: [SUED],
        startDate: "2027-02-08",
        equipmentIds: [crane],
      })
    );
    await scheduleSubmit(plan(EVA, { equipmentIds: [crane] }));
    const { bookingId } = await rescheduleSubmit(
      plan(EVA, { startDate: "2027-02-08", bookedBy: "customer" })
    );
    expect(await Booking.findById(bookingId).lean()).toMatchObject({
      equipmentIds: [],
    });
  });

  it("can be changed later; retired equipment is not offered", async () => {
    const { bookingId } = await scheduleSubmit(plan(EVA));
    await setBookingEquipment(String(bookingId), [crane]);
    expect(db.all(EquipmentDay)).toHaveLength(2);
    await setBookingEquipment(String(bookingId), []);
    expect(db.all(EquipmentDay)).toEqual([]);
    expect(await code(setBookingEquipment(String(bookingId), [trailer]))).toBe(
      "EQUIPMENT_NOT_FOUND"
    );
  });
});

describe("Montageteam bestätigt", () => {
  const responses = async () =>
    (await getSubmitBooking(EVA)).teamResponses.map((entry: any) => [
      String(entry.teamId),
      entry.status,
    ]);

  it("asks every team, and again after each change", async () => {
    await scheduleSubmit(plan(EVA));
    expect(await responses()).toEqual([]);

    on.add("teamConfirmation");
    const { bookingId } = await rescheduleSubmit(
      plan(EVA, { acceptedByTeamId: NORD })
    );
    expect(await responses()).toEqual([[NORD, "accepted"]]);
    await reassignBooking({
      bookingId: String(bookingId),
      fromTeamId: NORD,
      toTeamId: SUED,
    });
    expect(await responses()).toEqual([[SUED, "pending"]]);
  });
});

describe("Antwort des Teams", () => {
  const answer = (accepted: boolean, teamId = NORD) => ({
    teamId,
    accepted,
    reason: "Urlaub",
    byUserId: "user_1",
  });

  it("is stored and changes nothing else, also for a no", async () => {
    on.add("teamConfirmation");
    const { bookingId } = await scheduleSubmit(plan(EVA));
    await answerForTeam(String(bookingId), answer(false));
    const booking = await getSubmitBooking(EVA);
    expect(booking.teamResponses).toMatchObject([
      { status: "declined", reason: "Urlaub", respondedBy: "user_1" },
    ]);
    expect(booking).toMatchObject({ status: "confirmed", startDate: START });
    expect(daysOf(NORD)).toHaveLength(2);
    await answerForTeam(String(bookingId), answer(true));
    const [response] = (await getSubmitBooking(EVA)).teamResponses;
    expect(response).toMatchObject({ status: "accepted" });
    expect(response.reason).toBeUndefined();
    expect(
      await code(answerForTeam(String(bookingId), answer(true, SUED)))
    ).toBe("TEAM_NOT_FOUND");
  });

  it("offers teams that are free on the same days", async () => {
    const { bookingId } = await scheduleSubmit(plan(EVA));
    const names = async () =>
      (await findSubstitutes(String(bookingId), NORD)).map((team) => team.name);
    expect(await names()).toEqual(["Team Süd"]);
    await createBlock({ teamId: SUED, from: "2027-02-02", to: "2027-02-02" });
    expect(await names()).toEqual([]);
  });

  it("puts teams that can do everything first", () => {
    const teams = [
      { _id: "a", name: "A", color: "", capabilities: ["x"] },
      { _id: "b", name: "B", color: "", capabilities: ["x", "y"] },
    ];
    const found = substituteTeams({
      teams,
      days: [START],
      busy: new Set(),
      capabilities: [
        { key: "x", label: "Paneele" },
        { key: "y", label: "Speicher" },
      ],
      notTeamIds: [],
    });
    expect(found.map((team) => [team.name, team.lacks])).toEqual([
      ["B", []],
      ["A", ["Speicher"]],
    ]);
  });
});

describe("Dauer nach Aufwand", () => {
  it("plans with the choice of the office and keeps it when moved", async () => {
    await scheduleSubmit(plan(EVA, { workFactors: ["dismantling"] }));
    expect(await getSubmitBooking(EVA)).toMatchObject({ durationDays: 2 });

    on.add("complexityDuration");
    await rescheduleSubmit(plan(EVA, { workFactors: ["dismantling"] }));
    expect(await getSubmitBooking(EVA)).toMatchObject({ durationDays: 3 });
    await rescheduleSubmit(plan(EVA, { startDate: "2027-02-08" }));
    expect(await getSubmitBooking(EVA)).toMatchObject({
      durationDays: 3,
      effort: { parts: [{ label: "Demontage", days: 1 }], fixedDays: null },
    });
    await rescheduleSubmit(plan(EVA, { fixedDays: 1 }));
    expect(await getSubmitBooking(EVA)).toMatchObject({ durationDays: 1 });
  });
});
