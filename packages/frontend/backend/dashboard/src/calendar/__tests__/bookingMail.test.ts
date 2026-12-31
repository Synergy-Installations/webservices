import { describe, expect, it } from "vitest";
import { parseIcs } from "../../scheduling/ics";
import { bookingCalendarFile } from "../bookingIcs";
import {
  BookingMailKind,
  BookingView,
  customerMail,
  teamMail,
} from "../bookingMail";

const view = (changes: Partial<BookingView> = {}): BookingView => ({
  kind: "booked",
  submitId: "a1",
  customerName: "Eva <Muster>",
  phone: "0660 1",
  email: "eva@example.com",
  address: "Testgasse 1",
  kWp: 0,
  startDate: "2027-02-01",
  endDate: "2027-02-02",
  workingDays: ["2027-02-01", "2027-02-02"],
  teams: [
    { id: "t1", name: "Team Nord", color: "#112233", labels: ["Paneele"] },
    { id: "t2", name: "Team Süd", color: "", labels: ["Speicher"] },
  ],
  uncovered: [],
  company: "Synergie Montagen",
  shortName: "Synergie",
  isOperator: true,
  office: "office@synergie.cc",
  site: "https://synergie.cc",
  ...changes,
});

describe("Mails zum Montagetermin", () => {
  it("names the old and the new days when it was moved", () => {
    const moved = view({
      kind: "rescheduled",
      previous: { startDate: "2027-01-20", endDate: "2027-01-21" },
    });
    for (const mail of [customerMail(moved), teamMail(moved, "t1")]) {
      expect(mail.text).toContain("Mo., 01.02.2027");
      expect(mail.text).toContain("Bisher: Mi., 20.01.2027 – Do., 21.01.2027");
      expect(mail.html).toContain("20.01.2027");
    }
  });

  it("escapes what comes from others", () => {
    expect(teamMail(view(), null).html).toContain("Eva &lt;Muster&gt;");
    expect(teamMail(view(), null).html).not.toContain("<Muster>");
  });

  it("says until when it is reserved, and that it is not fixed yet", () => {
    const { subject, text } = customerMail(
      view({ kind: "reserved", reservedUntil: "2027-01-18" })
    );
    expect(subject).toBe(
      "Ihr Montagetermin ist reserviert bis Mo., 18.01.2027"
    );
    expect(text).toContain("Fix wird der Termin mit Ihrem Auftrag");
  });

  it("offers nothing to do with an appointment that is over", () => {
    for (const kind of ["cancelled", "expired"] as BookingMailKind[]) {
      const { text } = customerMail(view({ kind }));
      expect(text).not.toContain("https://");
      expect(text).not.toContain("Testgasse");
    }
  });

  it("tells the team its own part and asks for an answer", () => {
    const { text } = teamMail(view({ asksTeams: true }), "t1");
    expect(text).toContain("Ihre Aufgaben: Paneele");
    expect(text).toContain("Weitere Teams: Team Süd (Speicher)");
    expect(text).toContain("Termin bestätigen: https://synergie.cc/");
    expect(text).toContain("Leistung: fehlt noch");
  });

  it("gives the office the reason and who could come instead", () => {
    const { subject, text } = teamMail(
      view({
        kind: "declined",
        declined: { team: "Team Nord", reason: "Urlaub" },
        notes: ["Frei und passend: Team West"],
      }),
      null
    );
    expect(subject).toContain("Team Nord hat abgelehnt");
    expect(text).toContain("Grund: Urlaub");
    expect(text).toContain("Team West");
  });
});

describe("bookingCalendarFile", () => {
  const file = (
    changes: Partial<BookingView>,
    sequence = 0,
    forCustomer = true
  ) => {
    const attachment = bookingCalendarFile(view(changes), {
      sequence,
      forCustomer,
    });
    return attachment && { ...attachment, text: String(attachment.content) };
  };

  it("replaces the entry when moved and removes it when cancelled", () => {
    const booked = file({});
    const moved = file({ kind: "rescheduled", startDate: "2027-02-08" }, 1);
    const cancelled = file({ kind: "cancelled" }, 2);
    const uid = /UID:(.+)/.exec(booked!.text)![1];
    expect(moved!.text).toContain(`UID:${uid}`);
    expect(moved!.text).toContain("SEQUENCE:1");
    expect(moved!.text).toContain("METHOD:PUBLISH");
    expect(cancelled!.text).toContain(`UID:${uid}`);
    expect(cancelled!.text).toContain("SEQUENCE:2");
    expect(cancelled!.text).toContain("METHOD:CANCEL");
    expect(parseIcs(cancelled!.text)[0].cancelled).toBe(true);
    expect(cancelled!.contentType).toContain("method=CANCEL");
  });

  it("has whole days and keeps the name from the customer's own file", () => {
    expect(file({})!.text).toContain("DTEND;VALUE=DATE:20270203");
    expect(file({})!.text).not.toContain("Muster");
    expect(file({}, 0, false)!.text).toContain("Muster");
  });

  it("does not exist for a reservation", () => {
    expect(file({ kind: "reserved" })).toBeNull();
    expect(file({ kind: "expired", isReservation: true })).toBeNull();
    expect(file({ kind: "cancelled", isReservation: true })).toBeNull();
  });
});
