import { describe, expect, it } from "vitest";
import {
  parseContactImport,
  planContactImport,
  suggestContactMapping,
} from "../contactImport";
import {
  changedFields,
  type ContactData,
  contactKeys,
  contactName,
  contactOfSubmit,
  contactSortKey,
  type DuplicateEntry,
  EMPTY_CONTACT,
  findDuplicates,
  missingIn,
  parseContact,
  phoneKey,
  withAdded,
  withoutAdded,
} from "../contacts";

const contact = (over: Partial<ContactData>): ContactData => ({
  ...EMPTY_CONTACT,
  ...over,
});
const anna = contact({
  firstName: "Anna",
  lastName: "Berger",
  emails: ["anna@example.com"],
  phones: ["0664 111 22 33"],
  addresses: [{ label: "", text: "Musterstraße 1\n8010 Graz" }],
});

describe("a contact", () => {
  it("has a name whatever is known", () => {
    expect(contactName(anna)).toBe("Anna Berger");
    expect(
      contactName(contact({ kind: "company", companyName: "Bau Muster" }))
    ).toBe("Bau Muster");
    expect(contactName(contact({ emails: ["a@example.com"] }))).toBe(
      "a@example.com"
    );
    expect(contactName(EMPTY_CONTACT)).toBe("Ohne Namen");
    expect(contactSortKey(anna)).toBe("berger anna");
  });

  it("knows a number however it is written", () => {
    for (const phone of [
      "0664 1112233",
      "+43 664 111 22 33",
      "0043 664 / 111 22 33",
      "+43 (0)664 1112233",
    ]) {
      expect(phoneKey(phone), phone).toBe("436641112233");
    }
    expect(phoneKey("12")).toBeNull();
    expect(contactKeys(anna).words).toContain("06641112233");
  });

  it("comes out of the questionnaire or of what the office typed", () => {
    const form = (uid: string, inputValue: string) => ({
      uid,
      selected: { inputValue },
    });
    expect(
      contactOfSubmit({
        title: "Dach",
        emailAddress: "Anna@Example.com ",
        data: {
          kontakt: {
            form: {
              a: form("submit-form-name", "Anna Berger"),
              b: form("submit-form-telephone", "0664 111 22 33"),
              c: form("submit-form-email", "privat@example.com"),
            },
          },
        },
      })
    ).toMatchObject({
      firstName: "Anna",
      lastName: "Berger",
      emails: ["anna@example.com", "privat@example.com"],
      phones: ["0664 111 22 33"],
    });
    expect(
      contactOfSubmit({
        title: "Dach Huber",
        manual: { firstName: "", lastName: "Huber", phone: "unbekannt" },
      })
    ).toMatchObject({ firstName: "", lastName: "Huber", phones: [] });
    // The name of the project is no name of a person.
    expect(contactOfSubmit({ title: "Dach Huber" })).toEqual(EMPTY_CONTACT);
  });

  it("says what is wrong", () => {
    expect(parseContact({ emails: ["x"], phones: ["abc"] })).toEqual({
      errors: {
        lastName: "Bitte einen Namen eintragen.",
        "emails.0": "Diese E-Mail-Adresse stimmt nicht.",
        "phones.0": "Diese Telefonnummer stimmt nicht.",
      },
    });
    expect(
      parseContact({
        kind: "company",
        companyName: " Bau  Muster ",
        emails: ["", "OFFICE@example.com", "office@example.com"],
        tags: ["Stammkunde ", "", "Stammkunde"],
        people: [{ name: "Max" }, {}],
      })
    ).toMatchObject({
      value: {
        companyName: "Bau Muster",
        emails: ["office@example.com"],
        tags: ["Stammkunde"],
        people: [{ name: "Max", role: "", email: "", phone: "" }],
      },
    });
  });

  it("the log names fields, not what stands in them", () => {
    const after = { ...anna, phones: ["0664 999"], note: "zahlt spät" };
    expect(changedFields(anna, after)).toEqual(["Telefon", "Notiz"]);
  });
});

describe("two contacts become one", () => {
  const other = contact({
    firstName: "Anna",
    lastName: "Berger-Huber",
    companyName: "Bau Muster",
    emails: ["anna@example.com", "neu@example.com"],
    phones: ["+43 664 1112233", "0316 555 66 77"],
    addresses: [
      { label: "", text: "Musterstr. 1, 8010 Graz" },
      { label: "Baustelle", text: "Feldweg 2" },
    ],
    note: "Hat einen Hund.",
    tags: ["Messe"],
  });

  it("only what is missing is added, the name stays", () => {
    const added = missingIn(anna, other);
    const merged = withAdded(anna, added);
    expect(merged).toEqual({
      ...anna,
      companyName: "Bau Muster",
      emails: ["anna@example.com", "neu@example.com"],
      phones: ["0664 111 22 33", "0316 555 66 77"],
      addresses: [...anna.addresses, { label: "Baustelle", text: "Feldweg 2" }],
      note: "Hat einen Hund.",
      tags: ["Messe"],
    });
    expect(withoutAdded(merged, added)).toEqual(anna);
  });

  it("taking it back keeps what was typed since", () => {
    const added = missingIn(anna, other);
    const since = {
      ...withAdded(anna, added),
      note: "Hat einen Hund.\n\nRuft gern am Abend an.",
      phones: ["0664 111 22 33", "0316 555 66 77", "0732 88 99 00"],
    };
    expect(withoutAdded(since, added)).toEqual({
      ...anna,
      note: "Ruft gern am Abend an.",
      phones: ["0664 111 22 33", "0732 88 99 00"],
    });
  });
});

describe("duplicates", () => {
  const entry = (
    _id: string,
    over: Partial<DuplicateEntry>
  ): DuplicateEntry => ({ ...EMPTY_CONTACT, _id, apartFrom: [], ...over });

  it("the surest reason counts, each contact once", () => {
    expect(
      findDuplicates([
        entry("a", {
          firstName: "Anna",
          lastName: "Berger",
          phones: ["0664 111 22 33"],
        }),
        entry("b", {
          firstName: "A.",
          lastName: "Berger",
          phones: ["+43 664 1112233"],
        }),
        entry("c", { firstName: "Berger", lastName: "Anna" }),
        entry("d", { firstName: "Max", lastName: "Müller" }),
        entry("e", { firstName: "Max", lastName: "Mueller" }),
        entry("f", { lastName: "Huber" }),
        entry("g", { lastName: "Huber" }),
      ])
    ).toEqual([
      { reason: "phone", ids: ["a", "b"] },
      { reason: "name", ids: ["d", "e"] },
    ]);
  });

  it("nobody is shown again after „Das sind verschiedene“", () => {
    const same = { firstName: "Max", lastName: "Müller" };
    expect(
      findDuplicates([
        entry("a", { ...same, apartFrom: ["b"] }),
        entry("b", same),
      ])
    ).toEqual([]);
  });
});

describe("a list of contacts", () => {
  const content = [
    "Nachname;Vorname;E-Mail;Telefon;PLZ;Ort;Straße;Firma",
    "Berger;Anna;anna@example.com;0316 1234567;8010;Graz;Musterstraße 1;",
    "Huber;Max;max@example.com;0664 7654321;;;;",
    "Huber;Max;MAX@example.com;;;;;",
    ";;;;8010;Graz;;",
    ";;keine;0664 1;;;;Bau Muster",
  ].join("\n");
  const mapping = suggestContactMapping(content.split("\n")[0].split(";"));

  it("guesses the columns", () => {
    expect(mapping).toEqual({
      lastName: "Nachname",
      firstName: "Vorname",
      email: "E-Mail",
      phone: "Telefon",
      postalCode: "PLZ",
      city: "Ort",
      street: "Straße",
      companyName: "Firma",
    });
  });

  it("says what would happen with each row", () => {
    const parsed = parseContactImport({
      kind: "file",
      content,
      mapping,
      tag: "Messe",
    });
    if ("error" in parsed) throw new Error(parsed.error);
    const { rows, actions } = planContactImport(parsed.value, [
      { _id: "1", contact: anna },
    ]);
    expect(rows.map(({ row, state }) => [row, state])).toEqual([
      [2, "added"],
      [3, "new"],
      [4, "skipped"],
      [5, "skipped"],
      [6, "new"],
    ]);
    expect(rows[2].reason).toContain("Max Huber");
    expect(rows[4].reason).toContain("keine");
    expect(actions[0]).toMatchObject({
      type: "add",
      contactId: "1",
      added: { phones: ["0316 1234567"], addresses: [], tags: ["Messe"] },
    });
    expect(actions.map(({ type }) => type)).toEqual([
      "add",
      "create",
      "create",
    ]);
    expect(actions[2]).toMatchObject({
      contact: { kind: "company", companyName: "Bau Muster", emails: [] },
    });
  });

  it("needs a name or an address, and every column once", () => {
    const parse = (chosen: object) =>
      parseContactImport({ kind: "file", content, mapping: chosen });
    expect(parse({ phone: "Telefon" })).toHaveProperty("error");
    expect(parse({ lastName: "Ort", city: "Ort" })).toHaveProperty("error");
    expect(parse({ lastName: "Gibt es nicht" })).toHaveProperty("error");
  });
});
