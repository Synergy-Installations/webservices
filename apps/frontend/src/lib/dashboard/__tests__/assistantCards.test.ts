import { beforeEach, describe, expect, it, vi } from "vitest";
import AuditLog from "@com.synergy/frontend-backend-dashboard/auditLog";
import Booking from "@com.synergy/frontend-backend-dashboard/booking";
import Chat from "@com.synergy/frontend-backend-dashboard/chat";
import { runInLanguage } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import Message from "@com.synergy/frontend-backend-dashboard/message";
import BillOfMaterials from "@com.synergy/frontend-backend-dashboard/models/billOfMaterials";
import ExtraService from "@com.synergy/frontend-backend-dashboard/models/extraService";
import Offer from "@com.synergy/frontend-backend-dashboard/models/offer";
import WorkDocument from "@com.synergy/frontend-backend-dashboard/models/workDocument";
import WorkTime from "@com.synergy/frontend-backend-dashboard/models/workTime";
import {
  addDays,
  todayKey,
} from "@com.synergy/frontend-backend-dashboard/montageDates";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import Team from "@com.synergy/frontend-backend-dashboard/team";
import TeamDayOccupancy from "@com.synergy/frontend-backend-dashboard/teamDayOccupancy";
import User from "@com.synergy/frontend-backend-dashboard/user";
import Vault from "@com.synergy/frontend-backend-dashboard/vault";
import { TOOLS } from "../../../app/[locale]/api/dashboard/assistant/_tools";
import { OLDER_PROPOSALS } from "../testing/areas";
import {
  cardFor,
  cardsFor,
  freeDaysFor,
  lineOf,
  runAs,
  waitingFile,
} from "../testing/assistant";
import { click } from "../testing/click";
import { germanOnCard } from "../testing/stillGerman";
import {
  emailOf,
  IDS,
  newWorld,
  PEOPLE,
  type Person,
  SECRETS,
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

let db: Awaited<ReturnType<typeof newWorld>>;
beforeEach(async () => {
  mails.length = 0;
  db = await newWorld();
});

const everything = () =>
  JSON.stringify(
    [
      Submit,
      Step,
      Message,
      WorkTime,
      ExtraService,
      BillOfMaterials,
      WorkDocument,
      Offer,
      AuditLog,
      Booking,
      TeamDayOccupancy,
    ].map((model) => db.all(model))
  );

/** Titles and names people gave. */
const named = () => [Chat, Vault, Team, User].map((model) => db.all(model));

const stepNow = () =>
  Step.findById(IDS.steps.current).lean<any>() as Promise<any>;

/**
 * Every tool that proposes something: an input that works for the office, and
 * who else gets a card: whoever may do it on the page. The others are
 * refused, before there is a card and again by the route.
 */
const PROPOSING: Record<
  string,
  {
    input: Record<string, unknown>;
    allowed: Person[];
    /** Whom the route lets do it as well; they have a card of their own. */
    alsoByRoute?: Person[];
    /** Changes the world first; adds to the input. */
    before?: () => Promise<Record<string, unknown>>;
  }
> = {
  nachricht_schreiben: {
    input: { unterhaltung: IDS.chat, text: "Guten Tag!" },
    allowed: ["office", "crew", "customer", "partner"],
  },
  schritt_weiterschalten: { input: {}, allowed: ["office"] },
  aufgaben_anlegen: {
    input: { aufgaben: [{ titel: "Leiter mitnehmen" }] },
    allowed: ["office", "crew", "partner"],
  },
  aufgabe_aendern: {
    input: { aufgabe: IDS.tasks.open, erledigt: true },
    allowed: ["office", "reader", "crew", "partner"],
  },
  schritt_planen: {
    input: { faellig: addDays(todayKey(), 5) },
    allowed: ["office", "crew", "partner"],
  },
  stunden_eintragen: {
    input: { tag: todayKey(), von: "07:00", bis: "15:00", personen: 2 },
    allowed: ["office", "reader", "crew"],
  },
  zusatzleistung_eintragen: {
    input: { tag: todayKey(), was: "Kabelkanal", personen: 1, stunden: 1 },
    allowed: ["office", "reader", "crew"],
  },
  material_eintragen: {
    input: { zeilen: [{ bezeichnung: "Klemme", menge: 4, einheit: "piece" }] },
    allowed: ["office"],
  },
  angaben_ergaenzen: { input: { nachname: "Muster" }, allowed: ["office"] },
  anfrage_anlegen: {
    input: { nachname: "Neu", herkunft: "phone" },
    allowed: ["office"],
  },
  angebotsentwurf: { input: {}, allowed: ["office"] },
  unterlage_vorbereiten: {
    input: { art: "workInstruction" },
    allowed: ["office"],
  },
  dateien_einsortieren: {
    input: {},
    // Only who has uploaded a file can sort it.
    allowed: ["office"],
    alsoByRoute: ["crew", "customer", "partner"],
    before: async () => ({
      dateien: [
        {
          datei: await waitingFile("office", "scan.pdf"),
          ort: `ordner:${IDS.folder}`,
          name: "Prüfbefund",
        },
      ],
    }),
  },
  termin_planen: {
    input: { art: "fix" },
    allowed: ["office"],
    before: firstFreeDay,
  },
  termin_verschieben: {
    input: {},
    allowed: ["office"],
    before: async () => ({ beginn: (await freeDaysFor("office"))[2] }),
  },
  termin_absagen: { input: {}, allowed: ["office"] },
  termin_fix_machen: {
    input: {},
    allowed: ["office"],
    before: async () => {
      const reserve = { art: "reservieren", ...(await firstFreeDay()) };
      await click("office", await cardFor("office", "termin_planen", reserve));
      mails.length = 0;
      return {};
    },
  },
  termin_antworten: { input: { zusage: true }, allowed: ["office", "crew"] },
  team_tauschen: {
    input: {},
    allowed: ["office"],
    before: async () => {
      const plan = { art: "fix", ...(await firstFreeDay()) };
      await click("office", await cardFor("office", "termin_planen", plan));
      mails.length = 0;
      return {};
    },
  },
  termin_waehlen: {
    input: {},
    allowed: ["customer"],
    alsoByRoute: ["office"],
    before: firstFreeDay,
  },
};

async function firstFreeDay() {
  await withoutBooking();
  return { beginn: (await freeDaysFor("office"))[0] };
}

/** A card of this kind, whoever may have it. */
async function makeCard(name: string) {
  const { allowed, input, before } = PROPOSING[name];
  const full = { ...input, ...(await before?.()) };
  return { full, proposal: await cardFor(allowed[0], name, full) };
}

describe("tools that propose", () => {
  it("all have a line in this test, or in assistantAreas.test.ts", () => {
    expect(Object.keys(PROPOSING).sort()).toEqual([...OLDER_PROPOSALS].sort());
  });

  describe.each(Object.keys(PROPOSING))("%s", (name) => {
    const { allowed, alsoByRoute = [] } = PROPOSING[name];
    const people = Object.keys(PEOPLE) as Person[];

    it("gives a card to who may do it, and nothing changes by it", async () => {
      const { full } = await makeCard(name);
      const before = everything();
      for (const person of people) {
        const outcome = await runAs(person, name, full, {
          anyRole: true,
          submitId: person === "stranger" ? null : IDS.submit,
        });
        const isAllowed = allowed.includes(person);
        expect([person, outcome.isError]).toEqual([person, !isAllowed]);
        expect(outcome.drafts.length > 0).toBe(isAllowed);
      }
      expect(everything()).toBe(before);
      expect(mails).toEqual([]);
    });

    it("speaks English on an English page", async () => {
      const { full } = await makeCard(name);
      const cards = await runInLanguage("en", () =>
        cardsFor(allowed[0], name, full)
      );
      for (const card of cards)
        expect(germanOnCard(card, [full, everything(), named()])).toEqual([]);
    });

    it("is refused by the route for everybody else, too", async () => {
      const { proposal } = await makeCard(name);
      const before = everything();
      for (const person of people) {
        if ([...allowed, ...alsoByRoute].includes(person)) continue;
        const { status } = await click(person, proposal);
        // Who may change something else in the Anfrage is answered, but
        // this field stays.
        expect([200, 401, 403, 404]).toContain(status);
        expect([person, everything() === before]).toEqual([person, true]);
      }
      expect((await click(null, proposal)).status).toBe(401);
      expect(mails).toEqual([]);
    });

    it("never reaches a foreign Anfrage", async () => {
      if (name === "anfrage_anlegen") return;
      const { full } = await makeCard(name);
      for (const person of ["crew", "customer", "partner"] as const) {
        const outcome = await runAs(
          person,
          name,
          { ...full, anfrage: IDS.foreign },
          { anyRole: true }
        );
        expect(outcome.isError).toBe(true);
        expect(outcome.text).not.toContain(SECRETS.foreignProject);
      }
    });
  });
});

describe("steps and tasks", () => {
  it("moves the Anfrage on and notes it as done with the assistant", async () => {
    await Step.create({
      submitId: IDS.submit,
      title: "Montage",
      order: 2.5,
      visibility: "public",
    });
    const proposal = await cardFor("office", "schritt_weiterschalten");
    expect(lineOf(proposal, "Jetzt")).toBe("Montage vorbereiten");
    expect(lineOf(proposal, "Dann")).toBe("Montage");
    expect(lineOf(proposal, "Noch nicht erledigt")).toBe(
      "Gerüst bestellen\nDach fotografieren"
    );
    expect((await click("office", proposal)).status).toBe(200);
    const submit = await Submit.findById(IDS.submit).lean<any>();
    expect(String(submit.currentStepId)).toBe(
      proposal.action.body.currentStepId
    );
    expect(mails).toEqual([]);
    const [last] = db.all(AuditLog).slice(-1);
    expect(last).toMatchObject({ via: "assistant", action: "update" });
  });

  it("adds a task for each card, as the person has changed it", async () => {
    const [first, second] = await cardsFor("crew", "aufgaben_anlegen", {
      aufgaben: [
        { titel: "Leiter mitnehmen" },
        { titel: "Zähler ablesen", foto_noetig: true },
      ],
    });
    await click("crew", first, { title: "Lange Leiter mitnehmen" });
    await click("crew", second);
    const { tasks } = await stepNow();
    expect(tasks.slice(2)).toMatchObject([
      { title: "Lange Leiter mitnehmen", needsPhoto: false },
      { title: "Zähler ablesen", needsPhoto: true },
    ]);
  });

  it("ticks a task and says that a photo is missing", async () => {
    const proposal = await cardFor("partner", "aufgabe_aendern", {
      aufgabe: IDS.tasks.photo,
      erledigt: true,
    });
    expect(lineOf(proposal, "Foto")).toContain("fehlt noch");
    await click("partner", proposal);
    expect((await stepNow()).tasks[1]).toMatchObject({ done: true });
    await expect(
      cardFor("partner", "aufgabe_aendern", {
        aufgabe: IDS.tasks.photo,
        erledigt: true,
      })
    ).rejects.toThrow("schon abgehakt");
  });

  it("plans a step for somebody by name", async () => {
    const proposal = await cardFor("office", "schritt_planen", {
      zustaendig: "Büro",
      faellig: "2027-03-01",
    });
    expect(lineOf(proposal, "Fällig")).toBe("Mo., 01.03.2027");
    expect(lineOf(proposal, "Bisher zuständig")).toBe("Max Monteur");
    await click("office", proposal);
    expect(await stepNow()).toMatchObject({ dueDate: "2027-03-01" });
    expect(String((await stepNow()).assigneeId)).toBe(PEOPLE.office.dbUserId);

    await click(
      "office",
      await cardFor("office", "schritt_planen", { zustaendig: null })
    );
    expect((await stepNow()).assigneeId).toBeNull();
    // The customer can never be responsible, nor somebody from outside.
    for (const zustaendig of ["Karin Kunde", "Fritz Fremd"]) {
      await expect(
        cardFor("office", "schritt_planen", { zustaendig })
      ).rejects.toThrow("wer bei diesem Schritt dabei ist");
    }
  });
});

describe("messages", () => {
  const newest = () => db.all(Message).slice(-1)[0];

  it("shows who gets it and whether the customer reads it", async () => {
    const inside = await cardFor("office", "nachricht_schreiben", {
      unterhaltung: IDS.hiddenChat,
      text: "Nur für uns.",
    });
    expect(lineOf(inside, "Kunde")).toBe("Sieht das nicht.");
    const proposal = await cardFor("office", "nachricht_schreiben", {
      unterhaltung: IDS.chat,
      text: "Wir kommen um 9 Uhr.",
    });
    expect(lineOf(proposal, "Kunde")).toBe("Liest mit.");
    expect(lineOf(proposal, "Bekommen eine E-Mail")).toBe(
      "Max Monteur, Paul Partner"
    );
    expect(
      (await click("office", proposal, { message: "Wir kommen um 9:30." }))
        .status
    ).toBe(201);
    expect(newest()).toMatchObject({ message: "Wir kommen um 9:30." });
    expect(mails.sort()).toEqual([emailOf("crew"), emailOf("partner")]);

    // The same card again: neither a second message nor a second mail.
    const count = db.all(Message).length;
    await click("office", proposal);
    expect(db.all(Message)).toHaveLength(count);
    expect(mails).toHaveLength(2);
  });

  it("takes the only conversation somebody may write in", async () => {
    const proposal = await cardFor("customer", "nachricht_schreiben", {
      text: "Ich bin ab 8 Uhr da.",
    });
    expect(lineOf(proposal, "In der Unterhaltung")).toBe("Mit dem Kunden");
    // For the customer: nothing about who else reads what.
    expect(lineOf(proposal, "Kunde")).toBeUndefined();
    await click("customer", proposal);
    expect(newest()).toMatchObject({ message: "Ich bin ab 8 Uhr da." });
    await expect(
      cardFor("office", "nachricht_schreiben", { text: "Hallo" })
    ).rejects.toThrow("mehrere Unterhaltungen");
  });

  it("writes into a step, but not where the person is not let in", async () => {
    const proposal = await cardFor("crew", "nachricht_schreiben", {
      unterhaltung: IDS.steps.current,
      text: "Gerüst steht.",
    });
    expect(lineOf(proposal, "Im Schritt")).toBe("Montage vorbereiten");
    await click("crew", proposal);
    expect(String(newest().stepId)).toBe(IDS.steps.current);
    for (const unterhaltung of [IDS.hiddenChat, IDS.steps.hidden]) {
      await expect(
        cardFor("customer", "nachricht_schreiben", {
          unterhaltung,
          text: "Hallo",
        })
      ).rejects.toThrow("darf diese Person");
    }
  });

  it("puts back the number the person typed", async () => {
    const write = (text: string) =>
      cardFor(
        "customer",
        "nachricht_schreiben",
        { text: "Rufen Sie mich an: [Telefon]" },
        { text }
      );
    expect(
      lineOf(await write("Schreib: meine Nummer ist 0664 765 43 21"), "Text")
    ).toBe("Rufen Sie mich an: 0664 765 43 21");
    const open = await write("Schreib ihnen meine Nummer");
    expect(lineOf(open, "Bitte ergänzen")).toBe("[Telefon] im Text");
  });
});

describe("on site", () => {
  it("adds up the hours of all people", async () => {
    const proposal = await cardFor("crew", "stunden_eintragen", {
      tag: todayKey(),
      von: "7:00",
      bis: "15:30",
      pause_minuten: 30,
      personen: 2,
      namen: "Max, Ben",
      kilometer: 40,
    });
    expect(lineOf(proposal, "Zusammen")).toBe("16 Stunden");
    expect(lineOf(proposal, "Personen")).toBe("2: Max, Ben");
    expect((await click("crew", proposal)).status).toBe(201);
    expect(db.all(WorkTime).slice(-1)[0]).toMatchObject({
      from: "07:00",
      to: "15:30",
      breakMinutes: 30,
      km: 40,
    });
  });

  it("says what does not fit before there is a card", async () => {
    await expect(
      cardFor("crew", "stunden_eintragen", {
        tag: addDays(todayKey(), 1),
        von: "07:00",
        bis: "15:00",
        personen: 1,
      })
    ).rejects.toThrow("Zukunft");
    await expect(
      cardFor("crew", "stunden_eintragen", {
        tag: todayKey(),
        von: "15:00",
        bis: "07:00",
        personen: 1,
      })
    ).rejects.toThrow("nach dem Beginn");
  });

  it("writes down extra work and material", async () => {
    await click(
      "crew",
      await cardFor("crew", "zusatzleistung_eintragen", {
        tag: todayKey(),
        was: "Zweite Steckdose",
        personen: 2,
        stunden: 1.5,
        material: "1 Dose",
      })
    );
    expect(db.all(ExtraService).slice(-1)[0]).toMatchObject({
      what: "Zweite Steckdose",
      hours: 1.5,
      state: "open",
    });
    const proposal = await cardFor("office", "material_eintragen", {
      zeilen: [
        { bezeichnung: "Klemme", menge: 1200, einheit: "piece" },
        { bezeichnung: "Rohr", menge: 2.5, einheit: "metre" },
      ],
    });
    expect(proposal.lines).toEqual([
      { label: "Klemme", value: `${(1200).toLocaleString("de-AT")} Stück` },
      { label: "Rohr", value: "2,5 m" },
    ]);
    expect((await click("office", proposal)).status).toBe(201);
    const [list] = db.all(BillOfMaterials);
    expect(list.lines.map((line: any) => line.name)).toEqual([
      "Kabel 4 mm²",
      "Klemme",
      "Rohr",
    ]);
  });
});

describe("Anfragen", () => {
  it("changes only what was named", async () => {
    const proposal = await cardFor(
      "office",
      "angaben_ergaenzen",
      { notiz: "Hund im Garten", telefon_aus_frage: true },
      { text: "Neue Nummer 0676 111 22 33, und: Hund im Garten" }
    );
    expect(lineOf(proposal, "Telefon")).toBe("0676 111 22 33");
    expect(Object.keys(proposal.action.body).sort()).toEqual(["note", "phone"]);
    expect((await click("office", proposal)).status).toBe(200);
    const { manual, emailAddress } = await Submit.findById(
      IDS.submit
    ).lean<any>();
    expect(manual).toMatchObject({
      firstName: "Karin",
      lastName: "Kunde",
      phone: "0676 111 22 33",
      address: "Musterweg 1, 1010 Wien",
      services: ["Speicher"],
      note: `${SECRETS.internalNote}\nHund im Garten`,
      source: "phone",
    });
    expect(emailAddress).toBe(emailOf("customer"));
  });

  it("makes a new one; Claude never sees the contact data", async () => {
    const text =
      "Bernd Beispiel, Testgasse 2 in Graz, 0664 999 88 77, " +
      "bernd@example.com, möchte einen Speicher";
    const proposal = await cardFor(
      "office",
      "anfrage_anlegen",
      {
        vorname: "Bernd",
        nachname: "Beispiel",
        adresse: "Testgasse 2, Graz",
        leistungen: ["Speicher"],
        herkunft: "whatsapp",
      },
      { submitId: null, text }
    );
    expect(lineOf(proposal, "Telefon")).toBe("0664 999 88 77");
    expect(lineOf(proposal, "E-Mail")).toBe("bernd@example.com");
    const { status, answer } = await click("office", proposal, {
      source: "phone",
    });
    expect(status).toBe(201);
    const created = await Submit.findById(answer.data._id).lean<any>();
    expect(created).toMatchObject({
      emailAddress: "bernd@example.com",
      manual: { lastName: "Beispiel", source: "phone" },
    });
    expect(mails).toEqual([]);
  });

  it("starts a paper, then goes on in its draft", async () => {
    const start = await cardFor("office", "unterlage_vorbereiten", {
      art: "assemblyOverview",
    });
    expect(start.action.path).toMatch(/\/papers$/);
    const before = db.all(WorkDocument).length;
    expect((await click("office", start)).status).toBe(201);
    expect(db.all(WorkDocument)).toHaveLength(before + 1);
    const next = await cardFor("office", "unterlage_vorbereiten", {
      art: "assemblyOverview",
    });
    expect(next.action.path).toMatch(/\/papers\/\w+\/draft$/);
  });

  it("lets Claude read messages for an offer only if that is on the card", async () => {
    const without = await cardFor("office", "angebotsentwurf");
    expect(without.action.body).toEqual({ messageIds: [] });
    const withMessages = await cardFor("office", "angebotsentwurf", {
      mit_nachrichten: true,
    });
    expect(withMessages.action.body.messageIds).toHaveLength(2);
    expect(lineOf(withMessages, "Claude liest")).toBe("with");
  });
});
