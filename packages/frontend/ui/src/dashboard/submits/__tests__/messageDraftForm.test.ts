import { describe, expect, it } from "vitest";
import type { MessageDraft } from "@com.synergy/frontend-backend-dashboard/messageDraft";
import {
  EMPTY_FORM,
  filledFormNotes,
  fillForm,
  messageDraftErrorText,
  NewSubmitFormState,
} from "../messageDraftForm";

const NOTHING: MessageDraft = {
  firstName: "",
  lastName: "",
  title: "",
  email: "",
  phone: "",
  address: "",
  services: [],
  note: "",
  source: null,
};
const anna: MessageDraft = {
  ...NOTHING,
  firstName: "Anna",
  lastName: "Müller",
  email: "anna@example.com",
  phone: "0676 1234567",
  services: ["Paneele", "Speicher"],
  note: "Möchte eine PV-Anlage mit Speicher.",
  source: "email",
};
const typed = (values: Partial<NewSubmitFormState>): NewSubmitFormState => ({
  ...EMPTY_FORM,
  ...values,
});

describe("fillForm", () => {
  it("fills in an empty form and says what is missing", () => {
    expect(fillForm(EMPTY_FORM, anna, null)).toEqual({
      form: { ...EMPTY_FORM, ...anna },
      filled: ["Name", "E-Mail", "Telefon", "Leistungen", "Notiz"],
      missing: ["Projektname", "Adresse"],
      kept: [],
    });
  });

  it("does not change what the office typed", () => {
    const form = typed({
      lastName: "Huber",
      phone: "0664 7654321",
      address: "Beispielweg 1",
      services: ["Wallbox"],
      source: "phone",
    });
    const result = fillForm(form, anna, null);
    expect(result.form).toEqual({
      ...form,
      email: anna.email,
      note: anna.note,
    });
    expect(result.filled).toEqual(["E-Mail", "Notiz"]);
    expect(result.kept).toEqual(["Name", "Telefon", "Leistungen"]);
    // The address is typed and not in the message: nothing to say about it.
    expect(result.missing).toEqual(["Projektname"]);
  });

  it("counts a typed field as filled if the message says the same", () => {
    const result = fillForm(typed({ email: "Anna@Example.com " }), anna, null);
    expect(result.form.email).toBe("Anna@Example.com ");
    expect(result.filled).toContain("E-Mail");
    expect(result.kept).toEqual([]);
  });

  it("does not mix two messages", () => {
    const first = fillForm(EMPTY_FORM, anna, null).form;
    const bernd: MessageDraft = {
      ...NOTHING,
      firstName: "Bernd",
      note: "Fragt nach einer Wallbox.",
      services: ["Wallbox"],
    };
    const second = fillForm(first, bernd, anna);
    expect(second.form).toEqual({
      ...EMPTY_FORM,
      firstName: "Bernd",
      note: "Fragt nach einer Wallbox.",
      services: ["Wallbox"],
    });
    expect(second.missing).toEqual([
      "Projektname",
      "E-Mail",
      "Telefon",
      "Adresse",
    ]);
  });

  it("keeps what the office corrected after the first message", () => {
    const first = fillForm(EMPTY_FORM, anna, null).form;
    const corrected = {
      ...first,
      phone: "0664 7654321",
      services: ["Speicher"],
    };
    const second = fillForm(corrected, { ...anna, title: "PV" }, anna);
    expect(second.form).toEqual({ ...corrected, title: "PV" });
    expect(second.kept).toEqual(["Telefon", "Leistungen"]);
  });

  it("does not invite a new address without a new tick", () => {
    const form = typed({ inviteCustomer: true });
    expect(fillForm(form, anna, null).form.inviteCustomer).toBe(false);
    expect(
      fillForm(typed({ email: anna.email, inviteCustomer: true }), anna, null)
        .form.inviteCustomer
    ).toBe(true);
  });

  it("does not change the form it got", () => {
    const form = typed({});
    fillForm(form, anna, null);
    expect(form).toEqual(EMPTY_FORM);
  });
});

describe("filledFormNotes", () => {
  const notesFor = (
    form: NewSubmitFormState,
    draft: MessageDraft,
    message = ""
  ) => filledFormNotes(fillForm(form, draft, null), message);

  it("lists what was filled in and what is missing", () => {
    expect(notesFor(EMPTY_FORM, anna, "anna@example.com")).toEqual([
      "Ausgefüllt: Name, E-Mail, Telefon, Leistungen und Notiz. Bitte alles prüfen.",
      "Nicht gefunden: Projektname und Adresse.",
    ]);
  });

  it("says what was not changed", () => {
    expect(notesFor(typed({ phone: "0664 7654321" }), anna)).toContain(
      "Nicht geändert, weil schon ausgefüllt: Telefon."
    );
    expect(
      notesFor(typed({ phone: "0664 7654321" }), {
        ...NOTHING,
        phone: anna.phone,
      })
    ).toEqual(["Nicht geändert, weil schon ausgefüllt: Telefon."]);
  });

  it("says so if there is nothing for the form", () => {
    expect(notesFor(EMPTY_FORM, NOTHING, "Frohe Weihnachten!")).toEqual([
      "In der Nachricht steht nichts für das Formular.",
    ]);
  });

  it("warns if the message holds several e-mail addresses", () => {
    const warning = expect.stringContaining("mehrere E-Mail-Adressen");
    expect(
      notesFor(EMPTY_FORM, anna, "Von: anna@example.com\nCc: bernd@example.com")
    ).toContainEqual(warning);
    // The firm's own address does not count.
    expect(
      notesFor(
        EMPTY_FORM,
        anna,
        "Von: anna@example.com\nAn: office@synergie.cc"
      )
    ).not.toContainEqual(warning);
  });
});

describe("messageDraftErrorText", () => {
  it("shows the text of the route", () => {
    for (const status of [400, 403, 422, 503]) {
      expect(
        messageDraftErrorText({ status, data: { error: "Bitte kürzen." } })
      ).toBe("Bitte kürzen.");
    }
  });

  it("has an own text for everything else", () => {
    for (const error of [
      { status: 500, data: { error: "Server error" } },
      { status: 401, data: { error: "Unauthorized" } },
      { status: "PARSING_ERROR", originalStatus: 504, data: "<html>" },
      { status: "FETCH_ERROR", error: "TypeError" },
      { status: 503, data: null },
      undefined,
    ]) {
      expect(messageDraftErrorText(error)).toContain(
        "konnte nicht ausgelesen werden"
      );
    }
  });
});
