import { describe, expect, it, vi } from "vitest";
import { bookingCalendarFile } from "../../../../calendar/bookingIcs";
import {
  type BookingView,
  customerMail,
} from "../../../../calendar/bookingMail";
import { documentPage } from "../../../../pdf/layout";
import { markup } from "../../../../pdf/html";
import { EMPTY_COMPANY } from "../../../../platform/company";
import { officeOf } from "../../../../ai/company";
import { buildInvitationMail } from "../invitationMail";
import { buildDashboardMail } from "../mailLayout";
import { withLook } from "../mailLook";

/** What other companies send reads and looks like them, not like SYNERGIE. */

const LOOK = {
  color: "#7a1f3d",
  accentColor: "#d97706",
  logoUrl: "https://synergie.cc/at-AT/api/company-logo/1/a.png",
};
const NONE = { color: "", accentColor: "", logoUrl: null };

const booking: BookingView = {
  kind: "booked",
  submitId: "a1",
  customerName: "Eva Muster",
  phone: "",
  email: "eva@example.com",
  address: "Testgasse 1",
  kWp: 0,
  startDate: "2027-02-01",
  endDate: "2027-02-02",
  workingDays: ["2027-02-01", "2027-02-02"],
  teams: [],
  uncovered: [],
  company: "Holz & Dach",
  shortName: "Holz & Dach",
  isOperator: false,
  office: "buero@holz.example",
  site: "https://holz.synergie.cc",
};

describe("withLook", () => {
  const mail = buildDashboardMail({
    subject: "Betreff",
    paragraphs: ['Farbe: style="background-color: #1890ff"'],
    button: { label: "Öffnen", url: "https://holz.synergie.cc/dashboard" },
  });

  it("changes nothing without a look", () => {
    expect(withLook(mail, NONE, "Holz")).toBe(mail);
  });

  it("puts logo and colours in, never into what people wrote", () => {
    const { html, text, subject } = withLook(mail, LOOK, 'Holz "&" Dach');
    expect(html).toContain('alt="Holz &quot;&amp;&quot; Dach"');
    expect(html).toContain("border-top: 4px solid #d97706");
    expect(html).toContain("background-color: #7a1f3d; color: #fff");
    expect(html).toContain("background-color: #1890ff&quot;");
    expect({ text, subject }).toEqual({
      text: mail.text,
      subject: mail.subject,
    });
  });
});

describe("another company", () => {
  it("signs with its own name", () => {
    const { text } = buildInvitationMail({
      kind: "invite",
      projectName: "PV-Anlage",
      inviterName: "",
      inviteeName: "",
      rights: [],
      actionUrl: "https://holz.synergie.cc",
      projectUrl: "https://holz.synergie.cc",
      companyName: "Holz & Dach",
    });
    expect(text).toContain("Das Team von Holz & Dach hat Sie");
  });

  it.each([
    ["without a look", undefined],
    ["with a look", LOOK],
  ])("has its appointments under its name, %s", (_name, look) => {
    vi.useFakeTimers({ now: new Date("2027-01-10T10:00:00Z") });
    const view = { ...booking, look };
    const { html } = customerMail(view);
    vi.useRealTimers();
    expect(html).toContain("© 2027 Holz &amp; Dach");
    expect(html).toContain(look?.color ?? "#0e7490");
    expect(html.includes(LOOK.logoUrl)).toBe(!!look);
    expect(html.replace(/https:\/\/\S+/g, "")).not.toMatch(/synergie/i);
    const file = bookingCalendarFile(view, { sequence: 0, forCustomer: true });
    expect(file!.content.toString("utf8")).toContain(
      "SUMMARY:Montage durch Holz & Dach"
    );
  });

  it("has its colour on PDFs, and only a real one", () => {
    const page = (accentColor: string) =>
      documentPage({
        title: "Angebot",
        company: { ...EMPTY_COMPANY, name: "Holz" },
        logo: null,
        accentColor,
        body: markup`<p>Text</p>`,
      });
    expect(page("#d97706")).toContain("solid #d97706");
    expect(page("red;} body{display:none")).toContain("solid #23b9d6");
  });

  it("asks Claude under its own name", () => {
    expect(
      officeOf({ isOperator: false, name: "Holz", shortName: "Holz" })
    ).not.toMatch(/synergie/i);
  });
});
