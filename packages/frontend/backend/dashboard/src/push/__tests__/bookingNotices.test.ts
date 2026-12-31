import mongoose from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { sent } = vi.hoisted(() => ({
  sent: [] as { ids: string[]; title: string; link: string }[],
}));
vi.mock("../../platform/companyContext", async (load) =>
  (
    await import("../../platform/__tests__/operatorByDefault")
  ).operatorByDefault(load)
);
vi.mock("../../db/utils/mongodb", () => ({
  default: async () => {},
  dbConnect: async () => {},
}));
vi.mock("../sendPush", () => ({
  mayPush: async () => true,
  sendPush: async (
    ids: string[],
    { title, link }: { title: string; link: string }
  ) => {
    sent.push({ ids, title, link });
  },
}));

import { useMemoryDb } from "../../calendar/__tests__/memoryDb";
import Booking from "../../db/models/booking";
import GuestAssignment from "../../db/models/guestAssignment";
import Submit from "../../db/models/submit";
import User from "../../db/models/user";
// Loaded late, so it has to be known before the first test.
import "../../builder/setupStore";
import { bookingAudiences, pushBooking } from "../bookingNotices";

const db = useMemoryDb(Object.values(mongoose.models));
const oid = () => new mongoose.Types.ObjectId();
const [SUBMIT, NORD, SUED] = [oid(), oid(), oid()];
const people = {
  monteurNord: { montageTeamId: NORD },
  monteurSued: { montageTeamId: SUED },
  office: { accessRights: ["montage:*"] },
  /** Works here, but has nothing to do with appointments. */
  sales: { accessRights: ["all:submits"] },
  /** On the Anfrage for a Subfirma. */
  helper: {},
  customer: {},
  /** On the Anfrage, but without „Lesen“. */
  guest: {},
  stranger: {},
};
type Name = keyof typeof people;
const ids = Object.fromEntries(
  Object.keys(people).map((name) => [name, oid()])
) as Record<Name, mongoose.Types.ObjectId>;

const book = async (teamIds: unknown[], more: object = {}) => {
  const _id = oid();
  await Booking.collection.insertOne({
    _id,
    inquiryId: SUBMIT,
    teamIds,
    ...more,
  });
  return _id;
};
/** Who heard what, by name. */
const heard = () =>
  Object.fromEntries(
    sent.flatMap(({ ids: to, title }) =>
      to.map((id) => [
        Object.keys(ids).find((name) => String(ids[name as Name]) === id),
        title,
      ])
    )
  );

beforeEach(async () => {
  db.clear();
  sent.length = 0;
  for (const name of Object.keys(people) as Name[]) {
    await User.collection.insertOne({
      _id: ids[name],
      createdUserAuthId: `clerk_${name}`,
      ...people[name],
    } as any);
  }
  await Submit.collection.insertOne({
    _id: SUBMIT,
    members: [
      { userUid: ids.customer, rights: ["read"] },
      { userUid: ids.guest, rights: [] },
      { userUid: ids.monteurNord, rights: ["read"] },
      { userUid: ids.office, rights: ["read"] },
      { userUid: ids.sales, rights: ["read"] },
      { userUid: ids.helper, rights: ["read"] },
    ],
  });
  await GuestAssignment.collection.insertOne({
    _id: oid(),
    submitId: SUBMIT,
    kind: "job",
    state: "accepted",
    people: [{ userId: ids.helper, since: new Date() }],
  } as any);
});

describe("notifications about an appointment", () => {
  it("reach the team, the office and the customer once each", async () => {
    await pushBooking(String(await book([NORD])), { kind: "booked" });
    expect(heard()).toEqual({
      monteurNord: "Neuer Termin",
      office: "Neuer Termin",
      customer: "Neuer Termin",
    });
    expect(sent.flatMap(({ ids: to }) => to)).toHaveLength(3);
    expect(sent.map(({ link }) => link).sort()).toEqual([
      // A tap opens the company it is about.
      "/at-AT/dashboard/montagekalender?firma=synergie",
      `/at-AT/dashboard/submits/${SUBMIT}/montagekalender?firma=synergie`,
      `/at-AT/dashboard/submits/${SUBMIT}/montagekalender?firma=synergie`,
    ]);
  });

  it("never go to whoever did it", async () => {
    await pushBooking(String(await book([NORD])), {
      kind: "cancelled",
      byUserId: "clerk_office",
    });
    expect(heard()).toEqual({
      monteurNord: "Termin abgesagt",
      customer: "Termin abgesagt",
    });
  });

  it("leave the customer out if the office does not inform them", async () => {
    const id = String(await book([NORD], { informCustomer: false }));
    await pushBooking(id, { kind: "booked" });
    expect(heard()).not.toHaveProperty("customer");
  });

  it("tell a team that is out that its days are free", async () => {
    const previousId = await book([NORD]);
    await pushBooking(String(await book([SUED])), {
      kind: "rescheduled",
      previousId,
    });
    expect(heard()).toEqual({
      monteurNord: "Termin abgesagt",
      monteurSued: "Neuer Termin",
      office: "Termin verschoben",
      customer: "Termin verschoben",
    });
  });

  it("tell only the office that a team cannot come", async () => {
    await pushBooking(String(await book([NORD])), {
      kind: "declined",
      byUserId: "clerk_monteurNord",
    });
    expect(heard()).toEqual({ office: "Team kann nicht" });
  });
});

describe("bookingAudiences", () => {
  const input = { teamIds: ["n"], informsCustomer: true };

  it("tells only two teams about an exchange", () => {
    const { teams, ...others } = bookingAudiences({
      ...input,
      kind: "booked",
      exchangedTeam: { from: "s", to: "n" },
    });
    expect(Array.from(teams)).toEqual([
      ["s", "bookingCancelled"],
      ["n", "bookingNew"],
    ]);
    expect(others).toEqual({});
  });

  it("calls a reservation that became fixed a new appointment", () => {
    expect(
      bookingAudiences({
        ...input,
        kind: "rescheduled",
        previousTeamIds: ["n"],
        wasReserved: true,
      })
    ).toMatchObject({ office: "bookingNew", customer: "bookingNew" });
  });

  it("leaves reminders to the mails", () => {
    for (const kind of ["reminder", "expired"] as const) {
      expect(bookingAudiences({ ...input, kind }).teams.size).toBe(0);
    }
  });
});
