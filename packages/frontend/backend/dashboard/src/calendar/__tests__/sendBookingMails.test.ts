import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../db/utils/mongodb", () => ({ dbConnect: vi.fn() }));
vi.mock("../../platform/companyContext", async (load) =>
  (
    await import("../../platform/__tests__/operatorByDefault")
  ).operatorByDefault(load)
);
const { off, mails, notes, broken } = vi.hoisted(() => ({
  notes: [] as unknown[][],
  broken: { look: null as Error | null, mail: null as Error | null },
  off: new Set<string>(),
  mails: [] as {
    to: string;
    subject: string;
    text: string;
    html: string;
    file: string;
  }[],
}));
vi.mock("../../platform/featureStore", () => ({
  isFeatureOn: async (key: string) => !off.has(key),
}));
vi.mock("../../helper/api/email/sendDashboardMail", () => ({
  sendDashboardMail: async (to: string, content: any, files: any[]) => {
    if (broken.mail) throw broken.mail;
    mails.push({ to, ...content, file: String(files[0]?.content ?? "") });
  },
}));

vi.mock("../../closing/noteFailure", () => ({
  noteFailure: async (...note: unknown[]) => void notes.push(note),
}));
vi.mock("../../companies/lookStore", async (load) => ({
  ...(await load<object>()),
  mailLook: async () => {
    if (broken.look) throw broken.look;
    return {};
  },
}));

import mongoose from "mongoose";
import Booking from "../../db/models/booking";
import CompanySetup from "../../db/models/companySetup";
import Equipment from "../../db/models/equipment";
import GuestAssignment from "../../db/models/guestAssignment";
import MontageTeamApplication from "../../db/models/montageTeamApplication";
import Submit from "../../db/models/submit";
import Team from "../../db/models/team";
import User from "../../db/models/user";
import { TimeLimitError } from "../../platform/timeLimit";
import { sendBookingMails, sendPlacedMails } from "../sendBookingMails";
import { useMemoryDb } from "./memoryDb";

const db = useMemoryDb([
  Booking,
  CompanySetup,
  Equipment,
  GuestAssignment,
  MontageTeamApplication,
  Submit,
  Team,
  User,
]);
const oid = () => new mongoose.Types.ObjectId();
const [SUBMIT, NORD, SUED] = [oid(), oid(), oid()];

const form = (uid: string, title: string) => ({
  uid,
  options: { o: { uid: title.toLowerCase(), title } },
  selected: { selectedOptionsUid: ["o"] },
});
const book = async (changes: object = {}) => {
  const _id = oid();
  await Booking.create({
    _id,
    inquiryId: SUBMIT,
    teamIds: [NORD],
    startDate: "2027-01-20",
    endDate: "2027-01-21",
    workingDays: ["2027-01-20", "2027-01-21"],
    durationDays: 2,
    teamCount: 1,
    leadTimeWeeks: 2,
    customerName: "Eva Muster",
    email: "eva@example.com",
    address: "Testgasse 1",
    kWp: 5,
    components: [],
    assignments: [
      {
        teamId: NORD,
        capabilities: [],
        labels: ["Speicher (Komponenten)", "Speicher (Dienstleistungen)"],
      },
    ],
    uncovered: ["komponenten:paneele"],
    ...changes,
  });
  return _id;
};
const to = (address: string) => mails.filter((mail) => mail.to === address);

beforeEach(async () => {
  db.clear();
  notes.length = 0;
  broken.look = broken.mail = null;
  off.clear();
  off.add("teamConfirmation");
  mails.length = 0;
  await Submit.collection.insertOne({
    _id: SUBMIT,
    emailAddress: "Eva@example.com",
    members: [],
    data: {
      q: {
        form: { a: form("interested-products-komponenten-cards", "Paneele") },
      },
    },
  });
  await Team.create([
    { _id: NORD, name: "Team Nord" },
    { _id: SUED, name: "Team Süd" },
  ]);
  for (const [montageTeamId, name] of [
    [NORD, "nord"],
    [SUED, "sued"],
  ] as const) {
    await User.collection.insertOne({
      _id: oid(),
      emailAddress: `${name}@example.com`,
      montageTeamId,
    });
  }
});

describe("sendBookingMails", () => {
  it("writes one mail each, with names instead of keys", async () => {
    await expect(sendPlacedMails({ bookingId: await book() })).resolves.toEqual(
      { sent: 3, failed: 0 }
    );
    expect(mails.map((mail) => mail.to).sort()).toEqual([
      "eva@example.com",
      "nord@example.com",
      "office@synergie.cc",
    ]);
    for (const { html, text } of mails) {
      expect(html).toContain("https://synergie.cc/");
      expect(`${html}${text}`).toContain("Paneele");
      expect(`${html}${text}`).not.toContain("komponenten:");
    }
  });

  it("writes as to the customer only to them and who is with them", async () => {
    const [office, partner, fitter, seller, guest] = Array.from(
      { length: 5 },
      oid
    );
    await User.collection.insertMany([
      { _id: office, emailAddress: "buero@example.com", montageTeamId: null },
      { _id: partner, emailAddress: "adam@example.com" },
      { _id: fitter, emailAddress: "max@example.com", montageTeamId: SUED },
      {
        _id: seller,
        emailAddress: "vera@example.com",
        accessRights: ["all:*"],
      },
      { _id: guest, emailAddress: "gast@example.com" },
    ]);
    // Works here for a Subfirma: not the customer either.
    await GuestAssignment.collection.insertOne({
      _id: oid(),
      submitId: SUBMIT,
      kind: "job",
      state: "accepted",
      people: [{ userId: guest, since: new Date() }],
    });
    await Submit.collection.updateOne(
      { _id: SUBMIT },
      {
        $set: {
          members: [office, partner, fitter, seller, guest].map((userUid) => ({
            userUid,
          })),
          manual: { createdBy: { dbUserId: String(office) } },
        },
      }
    );
    await sendPlacedMails({ bookingId: await book() });
    expect(mails.map((mail) => mail.to).sort()).toEqual([
      "adam@example.com",
      "eva@example.com",
      "nord@example.com",
      "office@synergie.cc",
    ]);
  });

  it("shows the customer one „Speicher“, the team where it belongs", async () => {
    await sendPlacedMails({ bookingId: await book() });
    expect(to("eva@example.com")[0].html).toContain("Speicher");
    expect(to("eva@example.com")[0].html).not.toContain("(Komponenten)");
    expect(to("nord@example.com")[0].html).toContain("Speicher (Komponenten)");
  });

  it("leaves the typed address out of the customer's mail if asked to", async () => {
    await sendPlacedMails(
      { bookingId: await book() },
      { hideAddressFromCustomer: true }
    );
    const [customer] = to("eva@example.com");
    expect(`${customer.html}${customer.file}`).not.toContain("Testgasse 1");
    expect(customer.file).toContain("BEGIN:VCALENDAR");
    expect(to("office@synergie.cc")[0].html).toContain("Testgasse 1");
  });

  it("does not write to the customer if the office does not want to", async () => {
    await sendPlacedMails({ bookingId: await book({ informCustomer: false }) });
    expect(to("eva@example.com")).toEqual([]);
    await sendBookingMails(await book({ status: "cancelled" }), {
      kind: "cancelled",
      informCustomer: false,
    });
    expect(to("eva@example.com")).toEqual([]);
    expect(to("office@synergie.cc")).toHaveLength(2);
  });

  it("says old and new, and tells teams that are out or new", async () => {
    const previousId = await book({ status: "cancelled" });
    const bookingId = await book({
      teamIds: [SUED],
      assignments: [],
      startDate: "2027-02-01",
      endDate: "2027-02-01",
      workingDays: ["2027-02-01"],
      calendarSequence: 1,
    });
    await sendPlacedMails({ bookingId, previousId });
    const [customer] = to("eva@example.com");
    expect(customer.subject).toContain("wurde geändert");
    expect(customer.text).toContain("Bisher: Mi., 20.01.2027");
    expect(customer.file).toContain("SEQUENCE:1");
    const [out] = to("nord@example.com");
    expect(out.subject).toContain("Montageauftrag abgesagt");
    expect(out.file).toContain("METHOD:CANCEL");
    expect(out.file).toContain("DTSTART;VALUE=DATE:20270120");
    const [come] = to("sued@example.com");
    expect(come.subject).toContain("Neuer Montageauftrag");
    expect(come.text).not.toContain("Bisher");
  });

  it("tells only the two teams about an exchange", async () => {
    await sendBookingMails(await book({ teamIds: [SUED], assignments: [] }), {
      kind: "booked",
      exchangedTeam: { from: String(NORD), to: String(SUED) },
    });
    expect(
      mails.map((mail) => [mail.to, mail.subject.split(":")[0]]).sort()
    ).toEqual([
      ["nord@example.com", "Montageauftrag abgesagt"],
      ["sued@example.com", "Neuer Montageauftrag"],
    ]);
  });

  it("speaks of a reservation, also when it was moved, without a file", async () => {
    const reserved = { status: "reserved", reservedUntil: "2027-01-10" };
    const previousId = await book({ ...reserved, status: "cancelled" });
    const bookingId = await book({ ...reserved, startDate: "2027-01-21" });
    await sendPlacedMails({ bookingId, previousId });
    expect(to("eva@example.com")[0].subject).toContain("ist reserviert bis");
    expect(mails.some((mail) => mail.file)).toBe(false);

    mails.length = 0;
    await sendPlacedMails({ bookingId: await book(), previousId });
    expect(to("eva@example.com")[0].subject).toContain("ist bestätigt");
  });

  it("tells only the office that a team said no", async () => {
    await sendBookingMails(await book(), {
      kind: "declined",
      declined: { teamId: String(NORD), reason: "Urlaub" },
      notes: ["An diesen Tagen frei: Team Süd"],
    });
    expect(mails.map((mail) => mail.to)).toEqual(["office@synergie.cc"]);
    expect(mails[0].text).toContain("Urlaub");
    expect(mails[0].text).toContain("Team Süd");
  });

  it("names equipment that did not come along when a customer moved", async () => {
    const equipmentIds = [oid()];
    await Equipment.create({
      _id: equipmentIds[0],
      name: "Kran",
      color: "#111111",
    });
    const previousId = await book({ status: "cancelled", equipmentIds });
    const bookingId = await book({ bookedBy: "customer" });
    await sendPlacedMails({ bookingId, previousId });
    expect(to("office@synergie.cc")[0].text).toContain(
      "nicht mehr dabei: Kran"
    );
    expect(to("nord@example.com")[0].text).not.toContain("Kran");
  });

  it("puts into the Fehlerbericht what nobody else has written down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const id = await book();
    broken.look = new Error("database");
    expect(await sendPlacedMails({ bookingId: id })).toEqual({
      sent: 0,
      failed: 1,
    });
    expect(notes).toEqual([["appointmentMail", broken.look, String(SUBMIT)]]);

    // Too slow: one entry, however many mails did not get out.
    broken.look = null;
    notes.length = 0;
    broken.mail = new TimeLimitError();
    const slow = await sendPlacedMails({ bookingId: id });
    expect(slow.failed).toBeGreaterThan(1);
    expect(notes).toEqual([["appointmentMail", broken.mail, String(SUBMIT)]]);

    // The mail itself notes that it was refused.
    notes.length = 0;
    broken.mail = new Error("SMTP");
    await sendPlacedMails({ bookingId: id });
    expect(notes).toEqual([]);
  });

  it("sends nothing when the mails are switched off", async () => {
    off.add("bookingMails");
    await expect(sendPlacedMails({ bookingId: await book() })).resolves.toEqual(
      { sent: 0, failed: 0 }
    );
    expect(mails).toEqual([]);
  });
});
