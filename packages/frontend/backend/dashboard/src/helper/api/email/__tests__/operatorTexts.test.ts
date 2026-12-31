import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { bookingCalendarFile } from "../../../../calendar/bookingIcs";
import {
  type BookingView,
  customerMail,
  teamMail,
} from "../../../../calendar/bookingMail";
import { buildRequestMail } from "../../../../material/materialRequest";
import { askForOfferDraft } from "../../../../offers/aiDraft";
import { EMPTY_CALCULATION } from "../../../../offers/calculation";
import { buildOfferMail } from "../../../../offers/offerMail";
import { documentFooter, documentPage } from "../../../../pdf/layout";
import { markup } from "../../../../pdf/html";
import { EMPTY_COMPANY } from "../../../../platform/company";
import { companyIdentity } from "../../../../platform/companyIdentity";
import { runAsCompany } from "../../../../platform/companyContext";
import { OPERATOR_ID } from "../../../../platform/tenant";
import { readMessageDraft } from "../../../../submits/readMessageDraft";
import { buildInvitationMail, type MailContent } from "../invitationMail";
import { buildStepAssignmentMail } from "../stepAssignmentMail";

vi.mock("../../../../db/utils/mongodb", () => ({
  dbConnect: async () => undefined,
}));

/**
 * For SYNERGIE everything reads and looks exactly as before there were other
 * companies: the snapshot was written with the texts of that time. If it
 * differs, the wording of SYNERGIE changed. Only update it on purpose.
 */

const booking: BookingView = {
  kind: "booked",
  submitId: "a1",
  customerName: "Eva Muster",
  phone: "0660 1",
  email: "eva@example.com",
  address: "Testgasse 1",
  kWp: 10,
  startDate: "2027-02-01",
  endDate: "2027-02-02",
  workingDays: ["2027-02-01", "2027-02-02"],
  teams: [
    { id: "t1", name: "Team Nord", color: "#112233", labels: ["Paneele"] },
  ],
  uncovered: [],
  company: "Synergie Montagen",
  shortName: "Synergie",
  isOperator: true,
  office: "office@synergie.cc",
  site: "https://synergie.cc",
};

const PROJECT = "PV-Anlage – Eva Muster";
const URL = "https://synergie.cc/at-AT/dashboard/submits/1";

/** What Claude is told, without asking it. */
const promptOf = async (
  ask: (deps: any) => Promise<unknown>
): Promise<string> => {
  let system = "";
  const create = async (body: { system: string }) => {
    system = body.system;
    throw new Error("Only the question matters");
  };
  const client = { beta: { messages: { create } } };
  const meter = { mayCall: async () => true, record: async () => undefined };
  await ask({ client, meter }).catch(() => undefined);
  return system;
};

/** What is sent in German; the same mail in other words comes with it. */
const asSent = ({ inWords: _inWords, ...mail }: MailContent) => mail;

const asOperator = <T>(work: () => Promise<T>) =>
  runAsCompany(OPERATOR_ID, work);

beforeAll(() => {
  vi.useFakeTimers({ now: new Date("2027-01-10T10:00:00Z"), toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterAll(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the texts of SYNERGIE stay as they are", () => {
  it.each([true, false])("invitation, with an account: %s", async (known) => {
    const { shortName } = await asOperator(companyIdentity);
    expect(
      asSent(
        buildInvitationMail({
          kind: known ? "added" : "invite",
          projectName: PROJECT,
          inviterName: "",
          inviteeName: "Eva Muster",
          rights: ["read"],
          actionUrl: URL,
          projectUrl: URL,
          companyName: shortName,
        })
      )
    ).toMatchSnapshot();
  });

  it("assignment to a step", async () => {
    const { shortName } = await asOperator(companyIdentity);
    expect(
      asSent(
        buildStepAssignmentMail({
          stepTitle: "Montage",
          projectName: PROJECT,
          assignerName: "",
          assigneeName: "",
          rights: ["read"],
          actionUrl: URL,
          hasAccount: true,
          companyName: shortName,
        })
      )
    ).toMatchSnapshot();
  });

  it("offer and material request", async () => {
    const { name } = await asOperator(companyIdentity);
    expect(
      asSent(
        buildOfferMail({
          offer: {
            kind: "offer",
            version: 1,
            number: "2027-004",
            title: "PV-Anlage",
            validUntil: "2027-03-31",
          } as any,
          url: URL,
          hasAccount: true,
          companyName: name,
        })
      )
    ).toMatchSnapshot();
    expect(
      buildRequestMail(
        {
          lines: [],
          text: {
            subject: "Preisanfrage",
            intro: "Bitte.",
            outro: "",
            place: "",
          },
        },
        name
      )
    ).toMatchSnapshot();
  });

  it("mails and calendar file of an appointment", async () => {
    const { name, shortName, isOperator } = await asOperator(companyIdentity);
    const view = { ...booking, company: name, shortName, isOperator };
    expect(asSent(customerMail(view))).toMatchSnapshot();
    expect(asSent(teamMail(view, null))).toMatchSnapshot();
    const file = bookingCalendarFile(view, { sequence: 0, forCustomer: true });
    expect(file!.content.toString("utf8")).toMatchSnapshot();
  });

  it("PDFs", () => {
    const company = { ...EMPTY_COMPANY, name: "Muster GmbH" };
    expect(
      documentPage({
        title: "Angebot 2027-004",
        company,
        logo: null,
        body: markup`<p>Text</p>`,
      }) + documentFooter(company)
    ).toMatchSnapshot();
  });

  it("questions to Claude", async () => {
    expect(
      await promptOf((deps) =>
        asOperator(() => readMessageDraft("Hallo", deps))
      )
    ).toMatchSnapshot();
    expect(
      await promptOf((deps) =>
        asOperator(() =>
          askForOfferDraft(
            { text: "Hallo", start: EMPTY_CALCULATION, articles: [] },
            deps
          )
        )
      )
    ).toMatchSnapshot();
  });
});
