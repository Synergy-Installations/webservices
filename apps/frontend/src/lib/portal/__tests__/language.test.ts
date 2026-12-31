/** The answers of the server and the mails, in the language they belong to. */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  all,
  as,
  call,
  get,
  HOLZ,
  mails,
  openWorld,
  OPERATOR,
  PEOPLE,
  type Person,
  speaks,
  resetWorld,
  switchOn,
} from "./world";

vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
});
vi.mock("@clerk/nextjs/server", async () => (await import("./world")).clerk);
vi.mock(
  "@com.synergy/frontend-backend-dashboard/sendDashboardMail",
  async () => (await import("./world")).mailbox
);
vi.mock(
  "@com.synergy/frontend-backend-dashboard/mail/sendDashboardMail",
  async () => (await import("./world")).mailbox
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/sendDashboardMail",
  async () => (await import("./world")).mailbox
);
vi.setConfig({ testTimeout: 60_000 });

const load = async () => ({
  help: await import("../../../app/[locale]/api/dashboard/help/route"),
  answer:
    await import("../../../app/[locale]/api/dashboard/operator/help/[requestId]/route"),
  profile:
    await import("../../../app/[locale]/api/dashboard/personal/profile/route"),
});
let route: Awaited<ReturnType<typeof load>>;

beforeAll(async () => {
  await openWorld();
  route = await load();
}, 120_000);
beforeEach(async () => {
  await resetWorld();
  await switchOn(OPERATOR, { companies: {}, helpRequests: {} });
  await switchOn(HOLZ, { personalProfile: {} });
});

const ask = (body: unknown, locale: "at-AT" | "en" = "at-AT") =>
  call(route.help, {}, { method: "POST", company: HOLZ, body, locale });

describe("answers of the server", () => {
  it("are in the language of the address", async () => {
    as("hugo");
    expect((await ask({ text: "  " })).body.error).toBe(
      "Bitte kurz schreiben, worum es geht."
    );
    expect((await ask({ text: "  " }, "en")).body.error).toBe(
      "Please write briefly what it is about."
    );
  });

  it("say what is wrong at each field, and keep the names of the fields", async () => {
    as("hugo");
    const { fields } = (
      await call(
        route.profile,
        {},
        {
          method: "PUT",
          company: HOLZ,
          body: { firstName: "", phone: "ruf an" },
          locale: "en",
        }
      )
    ).body;
    expect(Object.keys(fields).sort()).toEqual(["firstName", "phone"]);
    expect(Object.values(fields).join(" ")).not.toMatch(/[äöüß]|Bitte/);
  });

  it("leave alone what people wrote", async () => {
    as("hugo");
    const { body } = await ask({ text: "Firma schließen" }, "en");
    expect(body.data.requests[0].entries[0].text).toBe("Firma schließen");
  });
});

describe("mails", () => {
  /** Asks, gets an answer, and gives back the mail about it. */
  const answered = async (person: Person) => {
    as(person);
    await ask({ text: "Wie geht das?" });
    mails.length = 0;
    as("olga");
    const requestId = String(all("HelpRequest")[0]._id);
    await call(
      route.answer,
      { requestId },
      { method: "PUT", body: { text: "Bitte neu laden." } }
    );
    expect(mails).toHaveLength(1);
    return mails[0];
  };

  it("are German without a choice", async () => {
    const mail = await answered("hugo");
    expect(mail.subject).toBe("Antwort auf Ihre Frage");
    expect(mail.text).toContain("/at-AT/dashboard/hilfe");
  });

  it("are in the language the person chose, with links to it", async () => {
    get("User", PEOPLE.hugo)!.language = "en";
    const mail = await answered("hugo");
    expect(mail.subject).toBe("Answer to your question");
    expect(mail.text).toContain("/en/dashboard/hilfe");
    // Written by a person.
    expect(mail.text).toContain("Bitte neu laden.");
  });

  it("are in the language of the company, if the person chose none", async () => {
    speaks(HOLZ, "en");
    expect((await answered("hugo")).subject).toBe("Answer to your question");
  });

  it("follow the person, not their company", async () => {
    speaks(HOLZ, "en");
    get("User", PEOPLE.hugo)!.language = "de";
    expect((await answered("hugo")).subject).toBe("Antwort auf Ihre Frage");
  });
});
