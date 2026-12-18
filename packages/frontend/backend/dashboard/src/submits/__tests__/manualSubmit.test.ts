import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import Submit from "../../db/models/submit";
import { submitHeading } from "../../auth/invitations";
import { extractSubmitFields } from "../../scheduling/submitFields";
import {
  submitScopeOf,
  templateStepsForNewSubmit,
} from "../../templates/templateMatching";
import {
  buildManualEntry,
  firstManualSubmitError,
  MANUAL_CREATOR_RIGHTS,
  MANUAL_SERVICE_GROUP,
  MANUAL_SERVICE_OPTIONS,
  MANUAL_SOURCE_LABELS,
  MANUAL_SUBMIT_LIMITS,
  MANUAL_SUBMIT_SOURCES,
  manualContactValue,
  manualCustomerName,
  ManualSubmitInput,
  manualServices,
  parseManualSubmitInput,
} from "../manualSubmit";

const form = (overrides: Record<string, unknown> = {}) => ({
  title: "",
  firstName: "Anna",
  lastName: "Berger",
  email: "",
  phone: "",
  address: "",
  services: [],
  note: "",
  source: "phone",
  inviteCustomer: false,
  ...overrides,
});

const valueOf = (body: unknown): ManualSubmitInput => {
  const parsed = parseManualSubmitInput(body);
  if ("errors" in parsed) throw new Error(JSON.stringify(parsed.errors));
  return parsed.value;
};

const errorsOf = (body: unknown) => {
  const parsed = parseManualSubmitInput(body);
  return "errors" in parsed ? parsed.errors : {};
};

const creator = { userId: "user_1", dbUserId: "db1", name: "Büro" };

/** An Anfrage entered by hand, as it is stored. */
const manualSubmit = (overrides: Record<string, unknown> = {}) => {
  const input = valueOf(
    form({
      email: "Anna@Example.com ",
      phone: "+43 676 1234567",
      address: "Beispielweg 1\n4040 Linz",
      services: ["Speicher", "Wallbox"],
      ...overrides,
    })
  );
  return {
    title: input.title,
    emailAddress: input.email,
    data: {},
    manual: buildManualEntry(input, creator),
  };
};

describe("parseManualSubmitInput", () => {
  it("needs a name or a project name, nothing else", () => {
    expect(errorsOf(form())).toEqual({});
    expect(errorsOf(form({ firstName: "" }))).toEqual({});
    expect(
      errorsOf(form({ firstName: "", lastName: "", title: "Dachsanierung" }))
    ).toEqual({});
    expect(errorsOf(form({ firstName: " ", lastName: "" }))).toEqual({
      name: "Bitte einen Namen oder einen Projektnamen eingeben.",
    });
  });

  it("needs a known source", () => {
    for (const source of MANUAL_SUBMIT_SOURCES) {
      expect(valueOf(form({ source })).source).toBe(source);
      expect(MANUAL_SOURCE_LABELS[source]).toBeTruthy();
    }
    for (const source of [undefined, "", "fax", 1]) {
      expect(errorsOf(form({ source }))).toEqual({
        source: "Bitte wählen, wie die Anfrage kam.",
      });
    }
  });

  it("cleans up what was typed", () => {
    const value = valueOf(
      form({
        title: "  PV   Neubau ",
        firstName: " Anna  Maria ",
        email: " Anna@Example.COM ",
        address: " Beispielweg 1 \r\n\r\n\r\n 4040   Linz ",
        note: "\n Ruft am Montag an. \n",
      })
    );
    expect(value.title).toBe("PV Neubau");
    expect(value.firstName).toBe("Anna Maria");
    expect(value.email).toBe("anna@example.com");
    expect(value.address).toBe("Beispielweg 1\n\n4040 Linz");
    expect(value.note).toBe("Ruft am Montag an.");
  });

  it("checks e-mail and phone only if given", () => {
    expect(valueOf(form()).email).toBe("");
    for (const email of ["anna", "anna@example", "a b@example.com"]) {
      expect(errorsOf(form({ email })).email).toBe(
        "Bitte eine gültige E-Mail-Adresse eingeben."
      );
    }
    for (const phone of ["0676 1234567", "+43 (0)676/12 34-567"]) {
      expect(valueOf(form({ phone })).phone).toBe(phone);
    }
    for (const phone of ["12", "ruf an", "0676 12345 (abends)"]) {
      expect(errorsOf(form({ phone })).phone).toBe(
        "Bitte eine gültige Telefonnummer eingeben."
      );
    }
  });

  it("takes services only from the list, each once and in its order", () => {
    expect(
      valueOf(form({ services: ["Wallbox", "Paneele", "Wallbox"] })).services
    ).toEqual(["Paneele", "Wallbox"]);
    expect(valueOf(form({ services: undefined })).services).toEqual([]);
    for (const services of [["Atomkraft"], "Speicher", [1]]) {
      expect(errorsOf(form({ services })).services).toBe(
        "Bitte nur Leistungen aus der Liste wählen."
      );
    }
  });

  it("limits the length of every text", () => {
    const long = "a".repeat(5_000);
    expect(
      Object.keys(
        errorsOf(
          form({
            title: long,
            firstName: long,
            address: long,
            note: long,
            phone: "1".repeat(MANUAL_SUBMIT_LIMITS.phone + 1),
          })
        )
      ).sort()
    ).toEqual(["address", "name", "note", "phone", "title"]);
  });

  it("invites only if asked, and only with an e-mail address", () => {
    const email = "anna@example.com";
    expect(valueOf(form({ email })).inviteCustomer).toBe(false);
    expect(
      valueOf(form({ email, inviteCustomer: "true" })).inviteCustomer
    ).toBe(false);
    expect(valueOf(form({ email, inviteCustomer: true })).inviteCustomer).toBe(
      true
    );
    expect(errorsOf(form({ inviteCustomer: true }))).toEqual({
      email: "Zum Einladen bitte eine E-Mail-Adresse eingeben.",
    });
  });

  it("keeps the questionnaire only as an object", () => {
    const data = { "project-address": { title: "Projektadresse" } };
    expect(valueOf(form({ data })).data).toEqual(data);
    for (const broken of [undefined, null, "x", [1]]) {
      expect(valueOf(form({ data: broken })).data).toEqual({});
    }
  });

  it("answers broken bodies with errors", () => {
    for (const body of [null, undefined, "x", 1, []]) {
      const errors = errorsOf(body);
      expect(errors.name).toBeTruthy();
      expect(errors.source).toBeTruthy();
    }
  });

  it("names the first error in the order of the form", () => {
    expect(
      firstManualSubmitError(errorsOf({ phone: "x", email: "x", title: "A" }))
    ).toBe("Bitte eine gültige E-Mail-Adresse eingeben.");
    expect(firstManualSubmitError({})).toBe("");
  });
});

describe("buildManualEntry", () => {
  it("keeps who entered it and how it came, but not the e-mail address", () => {
    const { manual } = manualSubmit({ note: "Bitte zurückrufen" });
    expect(manual).toEqual({
      firstName: "Anna",
      lastName: "Berger",
      phone: "+43 676 1234567",
      address: "Beispielweg 1\n4040 Linz",
      services: ["Speicher", "Wallbox"],
      note: "Bitte zurückrufen",
      source: "phone",
      createdBy: creator,
    });
  });
});

describe("the funnel and the list", () => {
  const file = resolve(
    __dirname,
    "../../../../../shared/internationalization/messages/at-AT.json"
  );
  const question = JSON.parse(readFileSync(file, "utf8")).LandingPage.ContactUs
    .Funnel.questions["interested-products-komponenten"];

  it("offer the same services under the same title", () => {
    const options = Object.values(question.form).flatMap((entry: any) =>
      Object.values(entry.options ?? {}).map((option: any) => option.title)
    );
    expect([...MANUAL_SERVICE_OPTIONS]).toEqual(options);
    expect(MANUAL_SERVICE_GROUP).toBe(question.title);
  });
});

describe("an Anfrage entered by hand reads like one from the funnel", () => {
  const submit = manualSubmit();

  it("gives name, e-mail, phone and address", () => {
    expect(manualCustomerName(submit)).toBe("Anna Berger");
    expect(manualContactValue(submit, "submit-form-name")).toBe("Anna Berger");
    expect(manualContactValue(submit, "submit-form-email")).toBe(
      "anna@example.com"
    );
    expect(manualContactValue(submit, "submit-form-telephone")).toBe(
      "+43 676 1234567"
    );
    expect(manualContactValue(submit, "submit-form-textarea-address")).toBe(
      "Beispielweg 1\n4040 Linz"
    );
    expect(manualContactValue(submit, "submit-form-textarea")).toBe("");
    expect(manualServices(submit)).toEqual(["Speicher", "Wallbox"]);
  });

  it("gives nothing for Anfragen from the funnel", () => {
    for (const funnel of [
      null,
      undefined,
      {},
      { manual: null },
      { data: {} },
    ]) {
      expect(manualCustomerName(funnel)).toBe("");
      expect(manualContactValue(funnel, "submit-form-name")).toBe("");
      expect(manualServices(funnel)).toEqual([]);
    }
    expect(
      manualContactValue({ emailAddress: "a@example.com" }, "submit-form-email")
    ).toBe("");
  });

  it("names the project in invitation mails", () => {
    expect(submitHeading(submit)).toBe("Anna Berger");
    expect(submitHeading({ ...submit, title: "PV Neubau" })).toBe(
      "PV Neubau – Anna Berger"
    );
  });

  it("gets the steps of the Vorlage for its components", () => {
    expect(submitScopeOf(submit).components).toEqual(["speicher", "wallbox"]);
    const mounting = templateStepsForNewSubmit(submit).find(
      (step) => step.key === "montage"
    );
    expect(mounting?.tasks).toEqual(
      expect.arrayContaining([
        "Speicher montieren, Fotos senden",
        "Wallbox montieren, Fotos senden",
      ])
    );
  });

  it("fills a Montagetermin", () => {
    expect(extractSubmitFields(submit)).toEqual({
      customerName: "Anna Berger",
      email: "anna@example.com",
      phone: "+43 676 1234567",
      address: "Beispielweg 1\n4040 Linz",
      kWp: 0,
      components: ["Speicher", "Wallbox"],
    });
    // The project name stands in for a missing customer name.
    expect(
      extractSubmitFields(
        manualSubmit({ firstName: "", lastName: "", title: "PV Neubau" })
      ).customerName
    ).toBe("PV Neubau");
  });

  it("lets answers given later in the questionnaire win", () => {
    const answered = {
      ...submit,
      data: {
        a: {
          form: {
            n: {
              uid: "submit-form-name",
              selected: { inputValue: "Anna Huber" },
            },
            p: { uid: "submit-form-telephone", selected: { inputValue: "" } },
            k: {
              uid: "interested-products-komponenten-cards",
              selected: { selectedOptions: ["Paneele"] },
            },
          },
        },
      },
    };
    expect(submitHeading(answered)).toBe("Anna Huber");
    const fields = extractSubmitFields(answered);
    expect(fields.customerName).toBe("Anna Huber");
    expect(fields.phone).toBe("+43 676 1234567");
    expect(fields.components).toEqual(["Paneele"]);
  });
});

describe("Submit model", () => {
  const { manual } = manualSubmit();

  it("stores an Anfrage entered by hand, with or without e-mail address", () => {
    const stored = new Submit({ data: {}, manual });
    expect(stored.validateSync()).toBeUndefined();
    expect(stored.toObject().manual).toEqual(manual);
    expect(
      new Submit({
        data: {},
        manual,
        emailAddress: "anna@example.com",
      }).validateSync()
    ).toBeUndefined();
  });

  it("refuses an unknown source and keeps funnel Anfragen free of it", () => {
    const broken = new Submit({
      data: {},
      manual: { ...manual, source: "fax" },
    });
    expect(broken.validateSync()?.errors["manual.source"]).toBeTruthy();
    const funnel = new Submit({ data: {}, emailAddress: "a@example.com" });
    expect(funnel.validateSync()).toBeUndefined();
    expect(funnel.toObject().manual).toBeUndefined();
  });

  it("takes the creator as a member with all rights", () => {
    const stored = new Submit({
      data: {},
      manual,
      members: [
        {
          userUid: "65a1b2c3d4e5f60718293a4b",
          userAuthId: "user_1",
          rights: [...MANUAL_CREATOR_RIGHTS],
          modifiedAt: new Date(),
        },
      ],
    });
    expect(stored.validateSync()).toBeUndefined();
    expect([...stored.members[0].rights]).toEqual([
      "read",
      "write",
      "assignRights",
    ]);
  });
});
