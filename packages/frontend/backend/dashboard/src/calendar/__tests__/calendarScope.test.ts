import { describe, expect, it } from "vitest";
import { bookingForViewer, calendarTeam } from "../calendarScope";
import {
  EQUIPMENT_COLOR,
  parseEquipment,
  parseEquipmentIds,
} from "../equipmentList";

const office = { isMontageAdmin: true, montageTeamId: null, userId: "office" };
const monteur = {
  isMontageAdmin: false,
  montageTeamId: "nord",
  userId: "eva",
};

describe("calendarTeam", () => {
  it("gives a Monteur the own team, whatever is asked", () => {
    expect(calendarTeam(monteur, null)).toBe("nord");
    expect(calendarTeam(monteur, "sued")).toBe("nord");
    expect(calendarTeam(monteur, "")).toBe("nord");
  });

  it("never means all teams for somebody without a team", () => {
    expect(() =>
      calendarTeam({ ...monteur, montageTeamId: null }, null)
    ).toThrow();
  });

  it("lets the office choose", () => {
    expect(calendarTeam(office, null)).toBeNull();
    expect(calendarTeam(office, "sued")).toBe("sued");
  });
});

describe("bookingForViewer", () => {
  const booking = {
    status: "reserved",
    createdBy: "eva",
    customerName: "Testkunde",
    effort: { parts: [], fixedDays: 3 },
    teamResponses: [
      { teamId: "nord", status: "accepted" },
      { teamId: "sued", status: "declined", reason: "Urlaub" },
    ],
  } as any;

  it("keeps the answers of other teams and internals back", () => {
    const seen = bookingForViewer(monteur, booking);
    expect(seen).toEqual({
      status: "reserved",
      customerName: "Testkunde",
      teamResponses: [{ teamId: "nord", status: "accepted" }],
      mayRelease: true,
    });
    expect(bookingForViewer(office, booking)).toBe(booking);
  });

  it("only offers to give up the own reservation", () => {
    for (const other of [{ createdBy: "max" }, { status: "confirmed" }]) {
      expect(bookingForViewer(monteur, { ...booking, ...other })).toMatchObject(
        { mayRelease: false }
      );
    }
  });
});

describe("Geräte", () => {
  it("wants a name and a colour", () => {
    const isNew = true;
    expect(parseEquipment({ name: "  Kran  groß " }, { isNew })).toEqual({
      value: { name: "Kran groß", color: EQUIPMENT_COLOR },
    });
    expect(parseEquipment({ name: " " }, { isNew })).toHaveProperty("error");
    expect(
      parseEquipment({ name: "Kran", color: "red" }, { isNew })
    ).toHaveProperty("error");
    expect(parseEquipment({ active: false }, { isNew: false })).toEqual({
      value: { active: false },
    });
  });

  it("takes each one once and nothing that is not an id", () => {
    const id = "0".repeat(24);
    expect(parseEquipmentIds([id, id])).toEqual([id]);
    expect(() => parseEquipmentIds(["kran"])).toThrow();
  });
});
