import { beforeEach, describe, expect, it, vi } from "vitest";

const { sendBatch, found } = vi.hoisted(() => {
  const found: Record<string, unknown> = {};
  return { sendBatch: vi.fn(), found };
});
/** A query that answers with `found[name]`, whatever is asked. */
const model = vi.hoisted(() => (name: string) => {
  const query: any = {
    select: () => query,
    lean: async () => found[name],
  };
  return { default: { findById: () => query, find: () => query } };
});
vi.mock("resend", () => ({
  Resend: class {
    batch = { send: sendBatch };
  },
}));
vi.mock("@com.synergy/frontend-backend-dashboard/booking", () =>
  model("booking")
);
vi.mock("@com.synergy/frontend-backend-dashboard/submit", () =>
  model("submit")
);
vi.mock("@com.synergy/frontend-backend-dashboard/team", () => model("teams"));
vi.mock("@com.synergy/frontend-backend-dashboard/user", () => model("users"));
vi.mock("@com.synergy/frontend-backend-dashboard/montageTeamApplication", () =>
  model("applications")
);

import { sendMontageBookingEmails } from "../../../app/[locale]/api/_email/montageBookingEmail";

const BOOKING = "65a1b2c3d4e5f60718293a4b";
const TEAM = "65a1b2c3d4e5f60718293a4c";

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "test");
  sendBatch.mockReset().mockResolvedValue({ data: {}, error: null });
  Object.assign(found, {
    booking: {
      _id: BOOKING,
      inquiryId: BOOKING,
      teamIds: [TEAM],
      customerName: "Eva",
      email: "eva@example.com",
      address: "Testgasse 1",
      kWp: 5,
      startDate: "2027-01-20",
      endDate: "2027-01-21",
      workingDays: ["2027-01-20", "2027-01-21"],
      assignments: [{ teamId: TEAM, capabilities: [], labels: [] }],
      uncovered: ["komponenten:paneele"],
    },
    submit: {
      emailAddress: "eva@example.com",
      members: [],
      data: {
        q: {
          form: {
            f: {
              uid: "interested-products-komponenten-cards",
              options: { p1: { uid: "paneele", title: "Paneele" } },
              selected: { selectedOptionsUid: ["p1"] },
            },
          },
        },
      },
    },
    teams: [{ _id: TEAM, name: "Team Nord", color: "#112233" }],
    users: [],
    applications: [],
  });
});

const mails = () =>
  sendBatch.mock.calls.flatMap(([batch]) => batch) as {
    to: string[];
    html: string;
  }[];
const mailTo = (to: string) => mails().find((mail) => mail.to[0] === to)!.html;

describe("sendMontageBookingEmails", () => {
  it("links to the website and names the address", async () => {
    await sendMontageBookingEmails(BOOKING, "booked");
    expect(mailTo("eva@example.com")).toContain("Testgasse 1");
    for (const { html } of mails()) {
      expect(html).toContain("https://synergie.cc/");
      expect(html).not.toContain("synergiemontagen.eco");
    }
  });

  it("names what is still open like the questionnaire, never with keys", async () => {
    await sendMontageBookingEmails(BOOKING, "booked");
    expect(mails()).toHaveLength(2);
    for (const { html } of mails()) {
      expect(html).toContain("Paneele");
      expect(html).not.toContain("komponenten:");
    }
  });

  it("leaves the typed address out of the customer's mail if asked to", async () => {
    await sendMontageBookingEmails(BOOKING, "booked", {
      hideAddressFromCustomer: true,
    });
    expect(mailTo("eva@example.com")).not.toContain("Testgasse 1");
    expect(mailTo("office@synergie.cc")).toContain("Testgasse 1");
  });
});
