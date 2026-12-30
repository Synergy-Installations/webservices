import { describe, expect, it } from "vitest";
import {
  cleanMessageDraft,
  emailAddressesIn,
  MAX_MESSAGE_LENGTH,
  parseMessageInput,
} from "../messageDraft";

const CHAT = `[14:05, 12.12.2026] Anna Müller: Guten Tag, wir hätten gerne eine PV-Anlage mit Speicher.
[14:06, 12.12.2026] Anna Müller: Meine Nummer ist 0676 / 123 45 67, Mail anna.mueller@example.com
[14:20, 12.12.2026] Synergie: Danke! Schreiben Sie uns gern an office@synergie.cc`;

const answer = {
  source: "whatsapp",
  firstName: "Anna",
  lastName: "Müller",
  email: "Anna.Mueller@example.com",
  phone: "0676 / 123 45 67",
  address: "Beispielweg 1\n4040 Linz",
  services: ["Speicher", "Paneele"],
  title: "PV-Anlage mit Speicher",
  note: "Möchte eine PV-Anlage mit Speicher.",
};

describe("parseMessageInput", () => {
  it("takes the text without spaces around it", () => {
    expect(parseMessageInput({ text: "  Hallo\nWelt \n" })).toEqual({
      text: "Hallo\nWelt",
    });
  });

  it("asks for a text if there is none", () => {
    for (const body of [
      null,
      {},
      { text: "" },
      { text: "  \n" },
      { text: 5 },
    ]) {
      expect(parseMessageInput(body)).toEqual({
        error: "Bitte zuerst eine Nachricht einfügen.",
      });
    }
  });

  it("refuses a text that is too long instead of cutting it", () => {
    expect(parseMessageInput({ text: "a".repeat(MAX_MESSAGE_LENGTH) })).toEqual(
      { text: "a".repeat(MAX_MESSAGE_LENGTH) }
    );
    expect(
      parseMessageInput({ text: "a".repeat(MAX_MESSAGE_LENGTH + 1) })
    ).toEqual({ error: expect.stringContaining("höchstens 20.000 Zeichen") });
  });
});

describe("emailAddressesIn", () => {
  it("finds every address once, as the dashboard stores it", () => {
    expect(
      emailAddressesIn(
        `Von: "Anna Müller" <Anna.Mueller@Example.com>
         Cc: mailto:bernd@example.org; -clara@example.net
         Meine Adresse ist anna.mueller@example.com.`
      )
    ).toEqual([
      "anna.mueller@example.com",
      "bernd@example.org",
      "clara@example.net",
    ]);
  });

  it("leaves out the addresses of the firm", () => {
    expect(emailAddressesIn(CHAT)).toEqual(["anna.mueller@example.com"]);
  });

  it("finds nothing in a text without an address", () => {
    expect(
      emailAddressesIn("Termin um 14:00 @ Linz, Tel. 0676 1234567")
    ).toEqual([]);
  });
});

describe("cleanMessageDraft", () => {
  it("takes over what stands in the message", () => {
    expect(cleanMessageDraft(answer, CHAT)).toEqual({
      ...answer,
      email: "anna.mueller@example.com",
      services: ["Paneele", "Speicher"],
    });
  });

  it("drops an e-mail address that does not stand in the message", () => {
    for (const email of [
      "anna@example.com",
      "mueller@example.com",
      "anna.mueller@example.co",
      "keine Adresse",
      null,
    ]) {
      expect(cleanMessageDraft({ ...answer, email }, CHAT).email).toBe("");
    }
  });

  it("never takes an address of the firm for the customer's", () => {
    expect(
      cleanMessageDraft({ ...answer, email: "office@synergie.cc" }, CHAT).email
    ).toBe("");
  });

  it("takes a phone number however it is written", () => {
    const phoneOf = (phone: unknown, text = CHAT) =>
      cleanMessageDraft({ ...answer, phone }, text).phone;
    expect(phoneOf("+43 676 1234567")).toBe("+43 676 1234567");
    expect(phoneOf("‪+43 676 1234567‬")).toBe("+43 676 1234567");
    expect(phoneOf("0676 1234567", "Ruf an: +43 (0)676/1234567")).toBe(
      "0676 1234567"
    );
  });

  it("drops a phone number that does not stand in the message", () => {
    for (const phone of ["0664 9999999", "123", "keine", null]) {
      expect(cleanMessageDraft({ ...answer, phone }, CHAT).phone).toBe("");
    }
  });

  it("knows only the services of the form, whatever the capitals", () => {
    expect(
      cleanMessageDraft(
        {
          ...answer,
          services: [
            "Kabelweg Und Potenzialausgleich",
            "wallbox",
            "Wallbox",
            "Wärmepumpe",
            7,
          ],
        },
        CHAT
      ).services
    ).toEqual(["Wallbox", "Kabelweg und Potenzialausgleich"]);
  });

  it("leaves the source open unless the message shows it", () => {
    expect(cleanMessageDraft({ ...answer, source: "email" }, CHAT).source).toBe(
      "email"
    );
    for (const source of ["unknown", "phone", undefined]) {
      expect(cleanMessageDraft({ ...answer, source }, CHAT).source).toBeNull();
    }
  });

  it("makes an empty draft out of an answer it cannot use", () => {
    for (const broken of [null, "text", [], {}]) {
      expect(cleanMessageDraft(broken, CHAT)).toEqual({
        firstName: "",
        lastName: "",
        title: "",
        email: "",
        phone: "",
        address: "",
        services: [],
        note: "",
        source: null,
      });
    }
  });
});
